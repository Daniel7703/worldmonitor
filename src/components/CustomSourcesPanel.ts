import '@/styles/custom-sources.css';
import type { CustomSource } from '@/types/custom-source';
import {
  addCustomSource,
  getCustomSources,
  removeCustomSource,
  setCustomSourceEnabled,
  subscribeCustomSourcesChange,
  updateCustomSource,
} from '@/services/custom-sources-service';
import { clearChildren, h } from '@/utils/dom-utils';

/** Type options for the source type dropdown. */
const TYPE_OPTIONS = [
  'custom', 'news', 'defense', 'tech', 'finance',
  'intel', 'research', 'nuclear', 'cyber', 'space',
] as const;

/** Language options for the language dropdown. */
const LANG_OPTIONS = [
  'zh', 'en', 'ru', 'ar', 'fr', 'de', 'ja', 'ko', 'es', 'pt',
] as const;

/** Truncate a URL for display, keeping the scheme and a readable tail. */
function truncateUrl(url: string, max = 48): string {
  if (url.length <= max) return url;
  const head = url.slice(0, max - 3);
  return `${head}...`;
}

/** Build the source list section (rows or empty state). */
function renderSourceList(sources: CustomSource[]): HTMLElement {
  if (sources.length === 0) {
    return h('div', { className: 'wm-cs-empty' }, '暂无自定义来源，点击下方按钮添加');
  }

  const list = h('div', { className: 'wm-cs-list' });

  for (const source of sources) {
    const row = h(
      'div',
      {
        className: `wm-cs-row${source.enabled ? '' : ' disabled'}`,
        dataset: { id: source.id },
      },
      h(
        'div',
        { className: 'wm-cs-row-info' },
        h('div', { className: 'wm-cs-row-name' }, source.name),
        h('div', { className: 'wm-cs-row-url' }, truncateUrl(source.url)),
      ),
      h(
        'span',
        {
          className: 'wm-cs-badge',
          dataset: { type: source.type },
        },
        source.type,
      ),
      h('button', {
        className: `wm-cs-toggle${source.enabled ? ' on' : ''}`,
        title: source.enabled ? '禁用' : '启用',
        onclick: () => setCustomSourceEnabled(source.id, !source.enabled),
      }),
      h(
        'div',
        { className: 'wm-cs-actions' },
        h('button', {
          className: 'wm-cs-action-btn',
          title: '编辑',
          onclick: () => showForm(source),
        }, '编辑'),
        h('button', {
          className: 'wm-cs-action-btn wm-cs-delete',
          title: '删除',
          onclick: () => {
            if (confirm(`确定删除来源「${source.name}」吗？`)) {
              removeCustomSource(source.id);
            }
          },
        }, '删除'),
      ),
    );
    list.appendChild(row);
  }

  return list;
}

/** Build a labeled form field. */
function field(label: string, input: HTMLElement, optional = false): HTMLElement {
  return h(
    'div',
    { className: 'wm-cs-field' },
    h(
      'label',
      { className: 'wm-cs-label' },
      label,
      optional ? h('span', { className: 'wm-cs-label-optional' }, '（可选）') : null,
    ),
    input,
  );
}

/** Build a text input with the given attributes. */
function textInput(placeholder: string, value: string): HTMLInputElement {
  const input = h('input', {
    className: 'wm-cs-input',
    type: 'text',
    placeholder,
    value,
  }) as HTMLInputElement;
  return input;
}

/** Build a select dropdown. */
function selectInput(
  options: readonly string[],
  selected: string,
  placeholder?: string,
): HTMLSelectElement {
  const select = h('select', { className: 'wm-cs-select' }) as HTMLSelectElement;
  if (placeholder) {
    const ph = document.createElement('option');
    ph.value = '';
    ph.textContent = placeholder;
    ph.disabled = true;
    select.appendChild(ph);
  }
  for (const opt of options) {
    const o = document.createElement('option');
    o.value = opt;
    o.textContent = opt;
    if (opt === selected) o.selected = true;
    select.appendChild(o);
  }
  return select;
}

// ── Form state ──
// Module-scoped so that showForm() can be called from row action buttons
// without threading state through every render. Only one form instance
// exists at a time (the panel is singleton within the settings modal).
let editingId: string | null = null;
let formContainer: HTMLElement | null = null;

/** Show the add/edit form, pre-filled when editing. */
function showForm(source?: CustomSource): void {
  if (!formContainer) return;
  editingId = source?.id ?? null;

  const name = source?.name ?? '';
  const url = source?.url ?? '';
  const type = source?.type ?? 'custom';
  const region = source?.region ?? '';
  const lang = source?.lang ?? '';

  const nameInput = textInput('来源名称', name);
  const urlInput = textInput('https://example.com/feed.xml', url);
  const typeSelect = selectInput(TYPE_OPTIONS, type);
  const regionInput = textInput('地区（如：中国、美国）', region);
  const langSelect = selectInput(LANG_OPTIONS, lang, '选择语言');

  const errorEl = h('div', { className: 'wm-cs-error' });

  const form = h(
    'div',
    { className: 'wm-cs-form' },
    h('div', { className: 'wm-cs-form-title' }, editingId ? '编辑自定义来源' : '添加自定义来源'),
    field('名称', nameInput),
    field('RSS URL', urlInput),
    h(
      'div',
      { className: 'wm-cs-field-row' },
      field('类型', typeSelect),
      field('地区', regionInput, true),
    ),
    field('语言', langSelect, true),
    errorEl,
    h(
      'div',
      { className: 'wm-cs-form-actions' },
      h('button', {
        className: 'wm-cs-btn',
        onclick: () => hideForm(),
      }, '取消'),
      h('button', {
        className: 'wm-cs-btn wm-cs-btn-primary',
        onclick: () => {
          const nameVal = nameInput.value.trim();
          const urlVal = urlInput.value.trim();

          if (!nameVal) {
            errorEl.textContent = '请输入来源名称';
            return;
          }
          if (!urlVal) {
            errorEl.textContent = '请输入 RSS URL';
            return;
          }
          if (!/^https?:\/\//i.test(urlVal)) {
            errorEl.textContent = 'URL 必须以 http:// 或 https:// 开头';
            return;
          }

          const input = {
            name: nameVal,
            url: urlVal,
            type: typeSelect.value || 'custom',
            region: regionInput.value.trim() || undefined,
            lang: langSelect.value || undefined,
          };

          if (editingId) {
            updateCustomSource(editingId, input);
          } else {
            addCustomSource(input);
          }
          hideForm();
        },
      }, editingId ? '保存' : '添加'),
    ),
  );

  clearChildren(formContainer);
  formContainer.appendChild(form);
  nameInput.focus();
}

/** Hide the form and reset editing state. */
function hideForm(): void {
  if (!formContainer) return;
  editingId = null;
  clearChildren(formContainer);
}

/**
 * Render the custom sources management panel into the given container.
 *
 * Returns a cleanup function that unsubscribes from source-change events.
 * The caller (UnifiedSettings) is responsible for invoking it on close/destroy.
 */
export function renderCustomSourcesPanel(container: HTMLElement): () => void {
  clearChildren(container);
  editingId = null;

  const panel = h('div', { className: 'wm-cs-panel' });
  const header = h('div', { className: 'wm-cs-header' });
  const listWrapper = h('div');
  formContainer = h('div');

  const render = (): void => {
    const sources = getCustomSources();

    // Header: title + count + add button
    clearChildren(header);
    header.appendChild(
      h(
        'div',
        { className: 'wm-cs-title' },
        h('span', null, '自定义来源'),
        h('span', { className: 'wm-cs-count' }, String(sources.length)),
      ),
    );
    header.appendChild(
      h('button', {
        className: 'wm-cs-add-btn',
        onclick: () => showForm(),
      }, '+ 添加自定义来源'),
    );

    // List
    clearChildren(listWrapper);
    listWrapper.appendChild(renderSourceList(sources));
  };

  render();

  panel.appendChild(header);
  panel.appendChild(listWrapper);
  panel.appendChild(formContainer);
  container.appendChild(panel);

  const unsubscribe = subscribeCustomSourcesChange(() => {
    render();
  });

  return () => {
    unsubscribe();
    editingId = null;
    formContainer = null;
    clearChildren(container);
  };
}
