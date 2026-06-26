/**
 * LabFlow API 클라이언트 — lab-handover.html 상단에 <script>로 포함
 *
 * 서버가 켜져 있으면 서버 모드, 꺼져 있으면 localStorage 단독 모드로 자동 전환
 */

const LabFlowAPI = (() => {
  const BASE = '';  // 같은 origin (서버가 HTML도 서빙)
  let serverMode = false;
  let sseSource = null;
  const changeHandlers = {};

  // 서버 연결 여부 확인
  async function probe() {
    try {
      const r = await fetch('/api/health', { signal: AbortSignal.timeout(1500) });
      return r.ok;
    } catch { return false; }
  }

  // SSE 연결
  function connectSSE(onEvent) {
    if (sseSource) sseSource.close();
    sseSource = new EventSource('/api/events');

    ['record:add','record:update','record:delete','settings:update'].forEach(evt => {
      sseSource.addEventListener(evt, e => {
        try { onEvent(evt, JSON.parse(e.data)); } catch {}
      });
    });

    sseSource.onerror = () => {
      console.warn('[LabFlow] SSE 연결 끊김, 5초 후 재연결...');
      setTimeout(() => connectSSE(onEvent), 5000);
    };
  }

  // ──────────────────────────────────────────
  // 공개 API
  // ──────────────────────────────────────────
  async function init(onRemoteChange) {
    serverMode = await probe();
    if (serverMode) {
      console.log('[LabFlow] 🟢 서버 모드');
      connectSSE(onRemoteChange);
    } else {
      console.log('[LabFlow] 🟡 로컬 모드 (서버 미연결)');
    }
    return serverMode;
  }

  // 레코드 목록 가져오기
  async function getRecords(type) {
    if (!serverMode) return null;  // null이면 caller가 localStorage 사용
    const r = await fetch(`/api/records/${type}`);
    if (!r.ok) throw new Error(`getRecords ${type}: ${r.status}`);
    return r.json();
  }

  // 레코드 추가
  async function addRecord(type, record) {
    if (!serverMode) return false;
    const r = await fetch(`/api/records/${type}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    if (!r.ok) {
      const err = await r.json();
      throw new Error(err.error || `addRecord: ${r.status}`);
    }
    return true;
  }

  // 레코드 수정 (버전 포함 필수)
  async function updateRecord(type, id, record) {
    if (!serverMode) return false;
    const r = await fetch(`/api/records/${type}/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(record)
    });
    if (r.status === 409) {
      const body = await r.json();
      // 409: 버전 충돌 — latest에 최신 데이터 포함
      const err = new Error(body.error);
      err.conflict = true;
      err.latest = body.latest;
      throw err;
    }
    if (!r.ok) {
      const err = await r.json();
      throw new Error(err.error || `updateRecord: ${r.status}`);
    }
    return true;
  }

  // 공지 삭제
  async function deleteRecord(type, id) {
    if (!serverMode) return false;
    const r = await fetch(`/api/records/${type}/${id}`, { method: 'DELETE' });
    if (!r.ok) {
      const err = await r.json();
      throw new Error(err.error || `deleteRecord: ${r.status}`);
    }
    return true;
  }

  // 설정 저장/조회
  async function getSetting(key) {
    if (!serverMode) return null;
    const r = await fetch(`/api/settings/${key}`);
    return r.ok ? r.json() : null;
  }

  async function setSetting(key, value) {
    if (!serverMode) return false;
    const r = await fetch(`/api/settings/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value)
    });
    return r.ok;
  }

  return { init, getRecords, addRecord, updateRecord, deleteRecord, getSetting, setSetting,
           get isServerMode() { return serverMode; } };
})();
