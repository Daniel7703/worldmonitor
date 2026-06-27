/**
 * Standalone webcam management window.
 * Loaded when the app is opened with ?webcam-manage=1 (from "Manage webcams" button).
 */
import type { WebcamFeed, WebcamRegion } from '@/components/LiveWebcamsPanel';
import {
  WEBCAM_FEEDS,
  BUILTIN_WEBCAM_IDS,
  loadWebcamFeeds,
  saveWebcamFeeds,
} from '@/components/LiveWebcamsPanel';
import { t } from '@/services/i18n';
import { setTrustedHtml, trustedHtml } from '@/utils/dom-utils';
import { escapeHtml } from '@/utils/sanitize';

const REGIONS: { key: WebcamRegion; label: string }[] = [
  { key: 'middle-east', label: 'Middle East' },
  { key: 'europe', label: 'Europe' },
  { key: 'americas', label: 'Americas' },
  { key: 'asia', label: 'Asia' },
  { key: 'space', label: 'Space' },
];

function customFeedIdFromHandle(handle: string): string {
  const normalized = handle.replace(/^@/, '').toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return 'custom-wc-' + normalized;
}

export async function initWebcamManageWindow(containerEl?: HTMLElement): Promise<void> {
  const appEl = containerEl ?? document.getElementById('app');
  if (!appEl) return;

  let feeds: WebcamFeed[] = loadWebcamFeeds();
  let suppressRowClick = false;

  function applyOrderFromDom(listEl: HTMLElement): void {
    const rows = listEl.querySelectorAll<HTMLElement>('.webcam-manage-row');
    const ids = Array.from(rows).map(el => el.dataset.feedId).filter((id): id is string => !!id);
    const map = new Map(feeds.map(f => [f.id, f]));
    feeds = ids.map(id => map.get(id)).filter((f): f is WebcamFeed => !!f);
    saveWebcamFeeds(feeds);
  }

  function setupListDnD(listEl: HTMLElement): void {
    let dragging: HTMLElement | null = null;
    let dragStarted = false;
    let startY = 0;
    const THRESHOLD = 6;

    listEl.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      const target = e.target as HTMLElement;
      if (target.closest('input, button, textarea, select')) return;
      const row = target.closest('.webcam-manage-row') as HTMLElement | null;
      if (!row || row.classList.contains('webcam-manage-row-editing')) return;
      dragging = row;
      dragStarted = false;
      startY = e.clientY;
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!dragging) return;
      if (!dragStarted) {
        if (Math.abs(e.clientY - startY) < THRESHOLD) return;
        dragStarted = true;
        dragging.classList.add('webcam-manage-row-dragging');
      }
      const target = document.elementFromPoint(e.clientX, e.clientY)?.closest('.webcam-manage-row') as HTMLElement | null;
      if (!target || target === dragging) return;
      const all = Array.from(listEl.querySelectorAll('.webcam-manage-row'));
      const idx = all.indexOf(dragging);
      const targetIdx = all.indexOf(target);
      if (idx === -1 || targetIdx === -1) return;
      if (idx < targetIdx) {
        target.parentElement?.insertBefore(dragging, target.nextSibling);
      } else {
        target.parentElement?.insertBefore(dragging, target);
      }
    });

    document.addEventListener('mouseup', () => {
      if (!dragging) return;
      if (dragStarted) {
        dragging.classList.remove('webcam-manage-row-dragging');
        applyOrderFromDom(listEl);
        suppressRowClick = true;
        setTimeout(() => { suppressRowClick = false; }, 0);
      }
      dragging = null;
      dragStarted = false;
    });
  }

  function getHiddenBuiltins(): WebcamFeed[] {
    const activeIds = new Set(feeds.map(f => f.id));
    return WEBCAM_FEEDS.filter(f => !activeIds.has(f.id));
  }

  function updateRestoreButton(): void {
    const btn = document.getElementById('webcamRestoreBtn');
    if (!btn) return;
    const hidden = getHiddenBuiltins();
    (btn as HTMLButtonElement).style.display = hidden.length > 0 ? '' : 'none';
  }

  function renderList(listEl: HTMLElement): void {
    setTrustedHtml(listEl, trustedHtml('', "legacy direct innerHTML migration"));
    for (const feed of feeds) {
      const isCustom = !BUILTIN_WEBCAM_IDS.has(feed.id);
      const row = document.createElement('div');
      row.className = 'webcam-manage-row live-news-manage-row';
      row.dataset.feedId = feed.id;

      const typeBadge = document.createElement('span');
      typeBadge.className = 'live-news-manage-row-type';
      typeBadge.textContent = feed.bilibiliRoomId ? 'BILI' : (isCustom ? 'CUSTOM' : 'BUILTIN');
      row.appendChild(typeBadge);

      const regionBadge = document.createElement('span');
      regionBadge.className = 'live-news-manage-row-type';
      regionBadge.textContent = feed.region.toUpperCase();
      regionBadge.style.minWidth = 'auto';
      row.appendChild(regionBadge);

      const nameSpan = document.createElement('span');
      nameSpan.className = 'live-news-manage-row-name';
      nameSpan.textContent = `${feed.city}, ${feed.country}`;
      row.appendChild(nameSpan);

      const infoSpan = document.createElement('span');
      infoSpan.className = 'live-news-manage-row-info';
      infoSpan.textContent = feed.bilibiliRoomId ? `B站 ${feed.bilibiliRoomId}` : feed.channelHandle;
      row.appendChild(infoSpan);

      const editBtn = document.createElement('span');
      editBtn.className = 'live-news-manage-row-edit';
      editBtn.textContent = '\u270E';
      editBtn.title = 'Edit';
      editBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (row.classList.contains('webcam-manage-row-dragging')) return;
        showEditForm(row, feed, listEl);
      });
      row.appendChild(editBtn);

      const removeX = document.createElement('span');
      removeX.className = 'live-news-manage-row-remove-x';
      removeX.textContent = '\u2715';
      removeX.addEventListener('click', (e) => {
        e.stopPropagation();
        feeds = feeds.filter(f => f.id !== feed.id);
        saveWebcamFeeds(feeds);
        renderList(listEl);
      });
      row.appendChild(removeX);

      row.addEventListener('click', (e) => {
        if (suppressRowClick || row.classList.contains('webcam-manage-row-dragging')) return;
        if ((e.target as HTMLElement).closest('input, button, textarea, select, .live-news-manage-row-remove-x, .live-news-manage-row-edit')) return;
        e.preventDefault();
        showEditForm(row, feed, listEl);
      });

      listEl.appendChild(row);
    }
    updateRestoreButton();
  }

  function showEditForm(row: HTMLElement, feed: WebcamFeed, listEl: HTMLElement): void {
    setTrustedHtml(row, trustedHtml('', "legacy direct innerHTML migration"));
    row.className = 'webcam-manage-row live-news-manage-row live-news-manage-row-editing';

    const handleInput = document.createElement('input');
    handleInput.type = 'text';
    handleInput.className = 'live-news-manage-edit-handle';
    handleInput.value = feed.channelHandle;
    handleInput.placeholder = '@ChannelName / YouTube handle';
    row.appendChild(handleInput);

    const cityInput = document.createElement('input');
    cityInput.type = 'text';
    cityInput.className = 'live-news-manage-edit-name';
    cityInput.value = feed.city;
    cityInput.placeholder = 'City';
    row.appendChild(cityInput);

    const countryInput = document.createElement('input');
    countryInput.type = 'text';
    countryInput.className = 'live-news-manage-edit-name';
    countryInput.value = feed.country;
    countryInput.placeholder = 'Country';
    row.appendChild(countryInput);

    const regionSelect = document.createElement('select');
    regionSelect.className = 'live-news-manage-edit-name';
    for (const r of REGIONS) {
      const opt = document.createElement('option');
      opt.value = r.key;
      opt.textContent = r.label;
      if (r.key === feed.region) opt.selected = true;
      regionSelect.appendChild(opt);
    }
    row.appendChild(regionSelect);

    const biliInput = document.createElement('input');
    biliInput.type = 'text';
    biliInput.className = 'live-news-manage-edit-name';
    biliInput.value = feed.bilibiliRoomId ?? '';
    biliInput.placeholder = 'Bilibili room ID (optional)';
    row.appendChild(biliInput);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'live-news-manage-remove live-news-manage-remove-in-form';
    removeBtn.textContent = t('components.liveNews.remove') ?? 'Remove';
    removeBtn.addEventListener('click', () => {
      feeds = feeds.filter(f => f.id !== feed.id);
      saveWebcamFeeds(feeds);
      renderList(listEl);
    });
    row.appendChild(removeBtn);

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'live-news-manage-save';
    saveBtn.textContent = t('components.liveNews.save') ?? 'Save';
    saveBtn.addEventListener('click', () => {
      const handle = handleInput.value.trim();
      if (!handle) return;
      const idx = feeds.findIndex(f => f.id === feed.id);
      if (idx === -1) return;
      feeds[idx] = {
        ...feed,
        channelHandle: handle.startsWith('@') ? handle : `@${handle}`,
        city: cityInput.value.trim() || feed.city,
        country: countryInput.value.trim() || feed.country,
        region: regionSelect.value as WebcamRegion,
        ...(biliInput.value.trim() ? { bilibiliRoomId: biliInput.value.trim() } : {}),
      };
      saveWebcamFeeds(feeds);
      renderList(listEl);
    });
    row.appendChild(saveBtn);

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'live-news-manage-cancel';
    cancelBtn.textContent = t('components.liveNews.cancel') ?? 'Cancel';
    cancelBtn.addEventListener('click', () => renderList(listEl));
    row.appendChild(cancelBtn);
  }

  // ── Render content into container (modal shell provided by caller) ──
  setTrustedHtml(appEl, trustedHtml(`
    <div class="live-channels-window-shell">
      <div class="live-channels-window-header">
        <span class="live-channels-window-title">Webcam management</span>
      </div>
      <div class="live-channels-window-content">
        <div class="live-news-manage-list-toolbar">
          <button type="button" class="live-news-manage-restore-defaults" id="webcamRestoreBtn" style="display: none;">Restore hidden webcams</button>
        </div>
        <div class="live-news-manage-list" id="webcamList"></div>
        <div class="live-news-manage-add-section">
          <span class="live-news-manage-add-title">Add custom webcam</span>
          <div class="live-news-manage-add">
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">Channel name / YouTube handle</label>
              <input type="text" class="live-news-manage-handle" id="webcamAddHandle" placeholder="@ChannelName (optional with Bilibili ID)" />
            </div>
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">City</label>
              <input type="text" class="live-news-manage-handle" id="webcamAddCity" placeholder="Beijing" />
            </div>
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">Country</label>
              <input type="text" class="live-news-manage-handle" id="webcamAddCountry" placeholder="China" />
            </div>
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">Region</label>
              <select class="live-news-manage-handle" id="webcamAddRegion">
                ${REGIONS.map(r => `<option value="${r.key}">${escapeHtml(r.label)}</option>`).join('')}
              </select>
            </div>
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">Fallback video ID (optional)</label>
              <input type="text" class="live-news-manage-handle" id="webcamAddFallback" placeholder="YouTube video ID" />
            </div>
            <div class="live-news-manage-add-field">
              <label class="live-news-manage-add-label">Bilibili room ID (optional)</label>
              <input type="text" class="live-news-manage-handle" id="webcamAddBili" placeholder="e.g. 24704967" />
            </div>
            <button type="button" class="live-news-manage-add-btn" id="webcamAddBtn">Add webcam</button>
          </div>
        </div>
      </div>
    </div>
  `, "legacy direct innerHTML migration"));

  const listEl = document.getElementById('webcamList');
  if (!listEl) return;
  setupListDnD(listEl);
  renderList(listEl);

  document.getElementById('webcamRestoreBtn')?.addEventListener('click', () => {
    const hidden = getHiddenBuiltins();
    if (hidden.length === 0) return;
    feeds = [...feeds, ...hidden];
    saveWebcamFeeds(feeds);
    renderList(listEl);
  });

  const addBtn = document.getElementById('webcamAddBtn') as HTMLButtonElement | null;
  addBtn?.addEventListener('click', () => {
    const handleInput = document.getElementById('webcamAddHandle') as HTMLInputElement | null;
    const cityInput = document.getElementById('webcamAddCity') as HTMLInputElement | null;
    const countryInput = document.getElementById('webcamAddCountry') as HTMLInputElement | null;
    const regionSelect = document.getElementById('webcamAddRegion') as HTMLSelectElement | null;
    const fallbackInput = document.getElementById('webcamAddFallback') as HTMLInputElement | null;
    const biliInput = document.getElementById('webcamAddBili') as HTMLInputElement | null;

    const raw = handleInput?.value?.trim() ?? '';
    const biliRoomId = biliInput?.value?.trim() || '';
    if (!raw && !biliRoomId) {
      handleInput?.classList.add('invalid');
      return;
    }

    const handle = raw ? (raw.startsWith('@') ? raw : `@${raw}`) : '';
    const id = biliRoomId ? `custom-wc-bili-${biliRoomId}` : customFeedIdFromHandle(handle);
    if (feeds.some(f => f.id === id)) {
      handleInput?.classList.add('invalid');
      return;
    }

    const city = cityInput?.value?.trim() || (biliRoomId ? `B站 ${biliRoomId}` : handle);
    const country = countryInput?.value?.trim() || 'Unknown';
    const region = (regionSelect?.value as WebcamRegion) ?? 'asia';
    const fallbackVideoId = fallbackInput?.value?.trim() || '';

    feeds.push({ id, city, country, region, channelHandle: handle, fallbackVideoId, ...(biliRoomId ? { bilibiliRoomId: biliRoomId } : {}) });
    saveWebcamFeeds(feeds);
    renderList(listEl);

    if (handleInput) handleInput.value = '';
    if (cityInput) cityInput.value = '';
    if (countryInput) countryInput.value = '';
    if (fallbackInput) fallbackInput.value = '';
    if (biliInput) biliInput.value = '';
  });
}
