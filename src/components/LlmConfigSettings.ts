/**
 * LLM Configuration Settings panel.
 *
 * Renders a unified settings UI for LLM model configuration with three
 * sections: global default, per-scenario overrides, and custom provider
 * management. Uses the `h()` DOM builder (no JSX), class-based component
 * pattern, and `wm-llm-` CSS prefix. Subscribes to config changes via
 * `subscribeLlmConfigChange()` and re-renders on every change.
 */

import '@/styles/llm-config.css';

import type {
  LlmCustomProvider,
  LlmModelInfo,
  LlmProviderEntry,
  LlmScenarioConfig,
  LlmScenarioInfo,
} from '@/types/llm-config';
import { getRuntimeScenarios } from '@/config/llm-scenarios';
import { getPresetProvider } from '@/config/llm-providers';
import {
  addCustomProvider,
  fetchProviderModels,
  getAllProviders,
  getCachedModels,
  getLlmApiKey,
  getLlmConfig,
  getModelsForProvider,
  getProviderById,
  hasApiKey,
  notifyModelsFetched,
  removeCustomProvider,
  resetScenarioConfig,
  setGlobalDefault,
  setLlmApiKey,
  setScenarioConfig,
  subscribeLlmConfigChange,
  updateCustomProvider,
} from '@/services/llm-config-service';
import { clearChildren, h } from '@/utils/dom-utils';

/** Form state for the add/edit custom provider form. */
interface CustomProviderFormState {
  visible: boolean;
  editingId: string | null;
  name: string;
  apiUrl: string;
  apiKey: string;
  models: { id: string; name: string }[];
  isLocal: boolean;
}

const DEFAULT_FORM_STATE: CustomProviderFormState = {
  visible: false,
  editingId: null,
  name: '',
  apiUrl: '',
  apiKey: '',
  models: [{ id: '', name: '' }],
  isLocal: false,
};

/** Format a provider label for the dropdown: "Name (本地/云端) ✓/⚠". */
function formatProviderLabel(provider: LlmProviderEntry): string {
  const locationTag = provider.isLocal ? '本地' : '云端';
  const keyTag = hasApiKey(provider.id) ? '✓' : '⚠';
  return `${provider.name} (${locationTag}) ${keyTag}`;
}

/** Create a toggle switch element (reuses ai-flow-switch CSS). */
function createToggle(checked: boolean, onChange: (checked: boolean) => void): HTMLElement {
  const input = h('input', { type: 'checkbox' }) as HTMLInputElement;
  if (checked) input.checked = true;
  input.addEventListener('change', () => onChange(input.checked));
  return h('label', { className: 'ai-flow-switch' }, input, h('span', { className: 'ai-flow-slider' }));
}

/** Create a styled select dropdown. */
function createSelect(
  options: { value: string; label: string; selected?: boolean }[],
  onChange: (value: string) => void,
): HTMLElement {
  const select = h('select', { className: 'unified-settings-select wm-llm-select' }) as HTMLSelectElement;
  for (const opt of options) {
    const optionEl = h('option', { value: opt.value }, opt.label) as HTMLOptionElement;
    if (opt.selected) optionEl.selected = true;
    select.appendChild(optionEl);
  }
  select.addEventListener('change', () => onChange(select.value));
  return select;
}

/** Create a labeled field row. */
function createField(label: string, child: HTMLElement): HTMLElement {
  return h('div', { className: 'wm-llm-field' },
    h('label', { className: 'wm-llm-field-label' }, label),
    child,
  );
}

/**
 * LLM Configuration Settings panel.
 *
 * Renders three collapsible sections for managing LLM provider/model
 * configuration. Re-renders automatically when the config changes.
 */
export class LlmConfigSettings {
  private container: HTMLElement;
  private unsubscribe: (() => void) | null = null;
  private formState: CustomProviderFormState = { ...DEFAULT_FORM_STATE };
  private fetchingProvider: string | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.unsubscribe = subscribeLlmConfigChange(() => this.render());
    this.render();
  }

  /** Clean up the subscription. */
  destroy(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  private async refreshModels(providerId: string): Promise<void> {
    if (this.fetchingProvider === providerId) return;
    this.fetchingProvider = providerId;
    try {
      const apiKey = getLlmApiKey(providerId);
      await fetchProviderModels(providerId, apiKey);
      notifyModelsFetched(providerId);
    } finally {
      this.fetchingProvider = null;
    }
  }

  /** Full re-render of the panel. */
  private render(): void {
    clearChildren(this.container);
    this.container.appendChild(
      h('div', { className: 'wm-llm-config' },
        this.renderGlobalDefaultSection(),
        this.renderScenariosSection(),
        this.renderCustomProvidersSection(),
      ),
    );

    const { providerId } = getLlmConfig().globalDefault;
    const provider = getPresetProvider(providerId);
    if (provider?.modelsEndpoint && !getCachedModels(providerId)) {
      this.refreshModels(providerId);
    }
  }

  // ── Section 1: Global Default ──

  private renderGlobalDefaultSection(): HTMLElement {
    const config = getLlmConfig();
    const { providerId, modelId } = config.globalDefault;
    const provider = getProviderById(providerId);

    return h('details', { className: 'wm-pref-group', open: true },
      h('summary', {}, '全局默认'),
      h('div', { className: 'wm-pref-group-content' },
        createField('供应商', this.renderProviderSelect(providerId, (newId) => {
          const models = getModelsForProvider(newId);
          const firstModel = models[0]?.id ?? '';
          setGlobalDefault(newId, firstModel);
          this.refreshModels(newId);
        })),
        createField('模型', this.renderModelSelect(providerId, modelId, (newId) => {
          setGlobalDefault(providerId, newId);
        })),
        this.renderCredentialInput(provider),
        provider?.description
          ? h('div', { className: 'wm-llm-hint' }, provider.description)
          : null,
      ),
    );
  }

  /** Render API key input or URL input (for Ollama/local providers). */
  private renderCredentialInput(provider: LlmProviderEntry | undefined): HTMLElement {
    if (!provider) return h('div', {});

    // Local providers (Ollama) use URL instead of API key
    if (provider.isLocal) {
      return this.renderUrlInput(provider);
    }

    return this.renderApiKeyInput(provider);
  }

  /** Render URL input for local providers (Ollama). */
  private renderUrlInput(provider: LlmProviderEntry): HTMLElement {
    const storedUrl = getLlmApiKey(provider.id);
    const currentUrl = storedUrl || provider.apiUrl;
    const input = h('input', {
      type: 'text',
      className: 'wm-llm-input',
      value: currentUrl,
      placeholder: 'http://localhost:11434/v1/chat/completions',
    }) as HTMLInputElement;

    const saveBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-primary',
    }, '保存');

    saveBtn.addEventListener('click', () => {
      setLlmApiKey(provider.id, input.value.trim());
    });

    return h('div', { className: 'wm-llm-field' },
      h('label', { className: 'wm-llm-field-label' }, 'API URL'),
      h('div', { className: 'wm-llm-input-row' }, input, saveBtn),
      h('div', { className: 'wm-llm-hint' }, '本地推理服务的 API 地址'),
    );
  }

  /** Render API key input with show/hide toggle. */
  private renderApiKeyInput(provider: LlmProviderEntry): HTMLElement {
    const existingKey = getLlmApiKey(provider.id);
    const hasKey = !!existingKey;
    const statusText = hasKey ? '✓ 已配置' : '⚠ 未配置';
    const statusClass = hasKey ? 'wm-llm-status wm-llm-status-ok' : 'wm-llm-status wm-llm-status-warn';

    const input = h('input', {
      type: 'password',
      className: 'wm-llm-input',
      placeholder: hasKey ? '••••••••（已配置，输入新值可替换）' : '输入 API Key',
    }) as HTMLInputElement;

    const toggleBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-icon',
      title: '显示/隐藏',
    }, '👁');

    toggleBtn.addEventListener('click', () => {
      input.type = input.type === 'password' ? 'text' : 'password';
    });

    const saveBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-primary',
    }, '保存');

    saveBtn.addEventListener('click', () => {
      setLlmApiKey(provider.id, input.value.trim());
      input.value = '';
    });

    // Signup link for preset providers
    const signupLink = 'signupUrl' in provider && provider.signupUrl
      ? h('a', {
          href: provider.signupUrl,
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'wm-llm-link',
        }, '获取 API Key →')
      : null;

    return h('div', { className: 'wm-llm-field' },
      h('label', { className: 'wm-llm-field-label' }, 'API Key'),
      h('div', { className: statusClass }, statusText),
      h('div', { className: 'wm-llm-input-row' }, input, toggleBtn, saveBtn),
      signupLink,
    );
  }

  // ── Section 2: Per-Scenario Override ──

  private renderScenariosSection(): HTMLElement {
    const config = getLlmConfig();
    const scenarios = getRuntimeScenarios();

    const rows = scenarios.map((scenario) => {
      const scenarioConfig = config.scenarios[scenario.id] || { enabled: true };
      return this.renderScenarioRow(scenario, scenarioConfig);
    });

    return h('details', { className: 'wm-pref-group' },
      h('summary', {}, '场景配置'),
      h('div', { className: 'wm-pref-group-content' },
        h('div', { className: 'wm-llm-hint wm-llm-mb-2' },
          '为不同使用场景单独配置供应商和模型参数。关闭"使用全局默认"后可自定义。'),
        ...rows,
      ),
    );
  }

  private renderScenarioRow(scenario: LlmScenarioInfo, config: LlmScenarioConfig): HTMLElement {
    const useGlobal = !config.providerId;
    const hasTempOverride = config.temperature !== undefined;
    const hasMaxTokensOverride = config.maxTokens !== undefined;

    // Provider/Model selectors (only visible when not using global default)
    const overrideControls = useGlobal ? null : h('div', { className: 'wm-llm-scenario-overrides' },
      createField('供应商', this.renderProviderSelect(config.providerId || '', (newId) => {
        const models = getModelsForProvider(newId);
        const firstModel = models[0]?.id ?? '';
        setScenarioConfig(scenario.id, { providerId: newId, modelId: firstModel });
        this.refreshModels(newId);
      })),
      createField('模型', this.renderModelSelect(
        config.providerId || '',
        config.modelId || '',
        (newId) => {
          setScenarioConfig(scenario.id, { modelId: newId });
        },
      )),
      this.renderTemperatureControl(scenario.id, config.temperature, hasTempOverride),
      this.renderMaxTokensControl(scenario.id, config.maxTokens, hasMaxTokensOverride),
    );

    return h('div', { className: 'wm-llm-scenario-row' },
      h('div', { className: 'wm-llm-scenario-header' },
        h('div', { className: 'wm-llm-scenario-info' },
          h('div', { className: 'wm-llm-scenario-name' }, scenario.name),
          h('div', { className: 'wm-llm-scenario-desc' }, scenario.description),
        ),
        h('div', { className: 'wm-llm-scenario-toggle' },
          h('span', { className: 'wm-llm-toggle-label' }, '使用全局默认'),
          createToggle(useGlobal, (checked) => {
            if (checked) {
              resetScenarioConfig(scenario.id);
            } else {
              // Initialize with global default values
              const globalConfig = getLlmConfig().globalDefault;
              setScenarioConfig(scenario.id, {
                providerId: globalConfig.providerId,
                modelId: globalConfig.modelId,
              });
            }
          }),
        ),
      ),
      overrideControls,
    );
  }

  /** Render temperature override control with enable checkbox + slider. */
  private renderTemperatureControl(
    scenarioId: string,
    temperature: number | undefined,
    enabled: boolean,
  ): HTMLElement {
    const value = temperature ?? 0.7;
    const slider = h('input', {
      type: 'range',
      className: 'wm-llm-slider',
      min: '0',
      max: '2',
      step: '0.1',
      value: String(value),
    }) as HTMLInputElement;

    const valueLabel = h('span', { className: 'wm-llm-slider-value' }, value.toFixed(1));

    slider.addEventListener('input', () => {
      valueLabel.textContent = parseFloat(slider.value).toFixed(1);
    });
    slider.addEventListener('change', () => {
      setScenarioConfig(scenarioId, { temperature: parseFloat(slider.value) });
    });

    const checkbox = h('input', { type: 'checkbox' }) as HTMLInputElement;
    if (enabled) checkbox.checked = true;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        setScenarioConfig(scenarioId, { temperature: parseFloat(slider.value) });
      } else {
        // Remove temperature override by setting to undefined
        setScenarioConfig(scenarioId, { temperature: undefined });
      }
    });

    return h('div', { className: 'wm-llm-field' },
      h('label', { className: 'wm-llm-field-label' },
        h('span', {}, '覆盖温度'),
        h('label', { className: 'wm-llm-checkbox-inline' },
          checkbox,
          h('span', {}, '启用'),
        ),
      ),
      h('div', { className: 'wm-llm-slider-row' }, slider, valueLabel),
    );
  }

  /** Render max tokens override control with enable checkbox + number input. */
  private renderMaxTokensControl(
    scenarioId: string,
    maxTokens: number | undefined,
    enabled: boolean,
  ): HTMLElement {
    const value = maxTokens ?? 4096;
    const input = h('input', {
      type: 'number',
      className: 'wm-llm-input',
      value: String(value),
      min: '1',
      max: '1000000',
    }) as HTMLInputElement;

    input.addEventListener('change', () => {
      const val = parseInt(input.value, 10);
      if (!Number.isNaN(val) && val > 0) {
        setScenarioConfig(scenarioId, { maxTokens: val });
      }
    });

    const checkbox = h('input', { type: 'checkbox' }) as HTMLInputElement;
    if (enabled) checkbox.checked = true;
    checkbox.addEventListener('change', () => {
      if (checkbox.checked) {
        const val = parseInt(input.value, 10);
        setScenarioConfig(scenarioId, { maxTokens: Number.isNaN(val) || val <= 0 ? 4096 : val });
      } else {
        setScenarioConfig(scenarioId, { maxTokens: undefined });
      }
    });

    return h('div', { className: 'wm-llm-field' },
      h('label', { className: 'wm-llm-field-label' },
        h('span', {}, '覆盖最大 Token 数'),
        h('label', { className: 'wm-llm-checkbox-inline' },
          checkbox,
          h('span', {}, '启用'),
        ),
      ),
      input,
    );
  }

  // ── Section 3: Custom Provider Management ──

  private renderCustomProvidersSection(): HTMLElement {
    const config = getLlmConfig();
    const customProviders = config.customProviders;

    const providerList = customProviders.length === 0
      ? h('div', { className: 'wm-llm-empty' }, '暂无自定义供应商')
      : h('div', { className: 'wm-llm-provider-list' },
          ...customProviders.map((p) => this.renderCustomProviderItem(p)),
        );

    const addBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-primary',
    }, '+ 添加自定义供应商');

    addBtn.addEventListener('click', () => {
      this.formState = { ...DEFAULT_FORM_STATE, visible: true };
      this.render();
    });

    const form = this.formState.visible ? this.renderCustomProviderForm() : null;

    return h('details', { className: 'wm-pref-group' },
      h('summary', {}, '自定义供应商'),
      h('div', { className: 'wm-pref-group-content' },
        h('div', { className: 'wm-llm-hint wm-llm-mb-2' },
          '添加 OpenAI 兼容的自定义供应商。API URL 需以 /chat/completions 结尾。'),
        providerList,
        form ?? addBtn,
      ),
    );
  }

  private renderCustomProviderItem(provider: LlmCustomProvider): HTMLElement {
    const editBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-small',
    }, '编辑');

    editBtn.addEventListener('click', () => {
      this.formState = {
        visible: true,
        editingId: provider.id,
        name: provider.name,
        apiUrl: provider.apiUrl,
        apiKey: getLlmApiKey(provider.id) || '',
        models: provider.models.map((m) => ({ id: m.id, name: m.name })),
        isLocal: provider.isLocal,
      };
      this.render();
    });

    const deleteBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-small wm-llm-btn-danger',
    }, '删除');

    deleteBtn.addEventListener('click', () => {
      removeCustomProvider(provider.id);
    });

    const modelCount = provider.models.length;
    const locationTag = provider.isLocal ? '本地' : '云端';

    return h('div', { className: 'wm-llm-provider-item' },
      h('div', { className: 'wm-llm-provider-item-info' },
        h('div', { className: 'wm-llm-provider-item-name' },
          `${provider.name} (${locationTag})`),
        h('div', { className: 'wm-llm-provider-item-meta' },
          `${modelCount} 个模型 · ${provider.apiUrl}`),
      ),
      h('div', { className: 'wm-llm-provider-item-actions' }, editBtn, deleteBtn),
    );
  }

  private renderCustomProviderForm(): HTMLElement {
    const isEdit = this.formState.editingId !== null;
    const nameInput = h('input', {
      type: 'text',
      className: 'wm-llm-input',
      value: this.formState.name,
      placeholder: '供应商名称',
    }) as HTMLInputElement;

    const urlInput = h('input', {
      type: 'text',
      className: 'wm-llm-input',
      value: this.formState.apiUrl,
      placeholder: 'https://api.example.com/v1/chat/completions',
    }) as HTMLInputElement;

    const keyInput = h('input', {
      type: 'password',
      className: 'wm-llm-input',
      value: this.formState.apiKey,
      placeholder: 'API Key（可选）',
    }) as HTMLInputElement;

    const localCheckbox = h('input', { type: 'checkbox' }) as HTMLInputElement;
    if (this.formState.isLocal) localCheckbox.checked = true;

    // Models list
    const modelsContainer = h('div', { className: 'wm-llm-models-list' });

    const renderModelRows = () => {
      clearChildren(modelsContainer);
      this.formState.models.forEach((model, index) => {
        const idInput = h('input', {
          type: 'text',
          className: 'wm-llm-input wm-llm-model-input',
          value: model.id,
          placeholder: '模型 ID',
        }) as HTMLInputElement;
        idInput.addEventListener('input', () => {
          this.formState.models[index]!.id = idInput.value;
        });

        const nameInputEl = h('input', {
          type: 'text',
          className: 'wm-llm-input wm-llm-model-input',
          value: model.name,
          placeholder: '显示名称',
        }) as HTMLInputElement;
        nameInputEl.addEventListener('input', () => {
          this.formState.models[index]!.name = nameInputEl.value;
        });

        const removeBtn = h('button', {
          type: 'button',
          className: 'wm-llm-btn wm-llm-btn-small wm-llm-btn-danger',
        }, '×');

        removeBtn.addEventListener('click', () => {
          this.formState.models.splice(index, 1);
          renderModelRows();
        });

        modelsContainer.appendChild(
          h('div', { className: 'wm-llm-model-row' }, idInput, nameInputEl, removeBtn),
        );
      });
    };

    renderModelRows();

    const addModelBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-small',
    }, '+ 添加模型');

    addModelBtn.addEventListener('click', () => {
      this.formState.models.push({ id: '', name: '' });
      renderModelRows();
    });

    // Save handler
    const handleSave = () => {
      const name = nameInput.value.trim();
      const apiUrl = urlInput.value.trim();
      const apiKey = keyInput.value.trim();
      const isLocal = localCheckbox.checked;

      if (!name) {
        nameInput.focus();
        return;
      }
      if (!apiUrl || !/^https?:\/\/.+\/chat\/completions/.test(apiUrl)) {
        urlInput.focus();
        return;
      }

      const models: LlmModelInfo[] = this.formState.models
        .filter((m) => m.id.trim())
        .map((m) => ({ id: m.id.trim(), name: m.name.trim() || m.id.trim() }));

      if (models.length === 0) {
        return;
      }

      if (isEdit && this.formState.editingId) {
        updateCustomProvider(this.formState.editingId, {
          name,
          apiUrl,
          models,
          isLocal,
        });
        if (apiKey) {
          setLlmApiKey(this.formState.editingId, apiKey);
        }
      } else {
        const newProvider = addCustomProvider({
          name,
          protocol: 'openai-compatible',
          apiUrl,
          models,
          isLocal,
        });
        if (apiKey) {
          setLlmApiKey(newProvider.id, apiKey);
        }
      }

      this.formState = { ...DEFAULT_FORM_STATE };
      this.render();
    };

    const saveBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn wm-llm-btn-primary',
    }, isEdit ? '保存' : '添加');

    saveBtn.addEventListener('click', handleSave);

    const cancelBtn = h('button', {
      type: 'button',
      className: 'wm-llm-btn',
    }, '取消');

    cancelBtn.addEventListener('click', () => {
      this.formState = { ...DEFAULT_FORM_STATE };
      this.render();
    });

    return h('div', { className: 'wm-llm-custom-form' },
      h('div', { className: 'wm-llm-form-title' }, isEdit ? '编辑供应商' : '添加供应商'),
      createField('名称', nameInput),
      createField('API URL', urlInput),
      createField('API Key', keyInput),
      h('div', { className: 'wm-llm-field' },
        h('label', { className: 'wm-llm-checkbox-row' },
          localCheckbox,
          h('span', {}, '本地供应商（无需 API Key）'),
        ),
      ),
      h('div', { className: 'wm-llm-field' },
        h('label', { className: 'wm-llm-field-label' }, '模型列表'),
        modelsContainer,
        addModelBtn,
      ),
      h('div', { className: 'wm-llm-form-actions' }, cancelBtn, saveBtn),
    );
  }

  // ── Shared helpers ──

  private renderProviderSelect(currentId: string, onChange: (id: string) => void): HTMLElement {
    const providers = getAllProviders();
    const options = providers.map((p) => ({
      value: p.id,
      label: formatProviderLabel(p),
      selected: p.id === currentId,
    }));
    return createSelect(options, onChange);
  }

  private renderModelSelect(
    providerId: string,
    currentModelId: string,
    onChange: (id: string) => void,
  ): HTMLElement {
    const models = getModelsForProvider(providerId);
    const provider = getPresetProvider(providerId);
    const isFetching = !!provider?.modelsEndpoint && !getCachedModels(providerId);

    const options: { value: string; label: string; selected?: boolean }[] = [];
    if (isFetching) {
      options.push({ value: '', label: '加载中...', selected: !currentModelId });
    }
    for (const m of models) {
      options.push({ value: m.id, label: m.name, selected: m.id === currentModelId });
    }
    if (options.length === 0) {
      options.push({ value: '', label: '（无可用模型）', selected: true });
    }
    return createSelect(options, onChange);
  }
}

/**
 * Mount the LLM configuration settings panel into the given container.
 * Returns a cleanup function that unsubscribes from config changes.
 */
export function renderLlmConfigSettings(container: HTMLElement): () => void {
  const instance = new LlmConfigSettings(container);
  return () => instance.destroy();
}
