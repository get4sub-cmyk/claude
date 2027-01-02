// 선생님 컴퓨터(방장)와 학생 컴퓨터의 직접 연결(WebRTC). 연결 신호만 Supabase를 거친다.
const RTC_SETUP = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] };

// 주소 후보를 다 모은 뒤 한 번에 보낸다.
const gathered = (pc) => new Promise((resolve) => {
  if (pc.iceGatheringState === 'complete') { resolve(); return; }
  const timer = setTimeout(resolve, 2500);
  pc.addEventListener('icegatheringstatechange', () => {
    if (pc.iceGatheringState === 'complete') { clearTimeout(timer); resolve(); }
  });
});

const parse = (text) => { try { return JSON.parse(text); } catch { return null; } };

export function createHostNet(rpc, auth) {
  const peers = new Map();      // 학생 id -> { pc, channel, offer }
  let closed = false, polling = false;
  const net = { onMessage: () => {}, onOpen: () => {}, onClose: () => {} };

  function drop(id) {
    const peer = peers.get(id);
    if (!peer) return;
    peers.delete(id);
    peer.pc.close();
    net.onClose(id);
  }

  async function accept(id, offer) {
    drop(id);
    const pc = new RTCPeerConnection(RTC_SETUP);
    const peer = { pc, channel: null, offer };
    peers.set(id, peer);
    pc.ondatachannel = ({ channel }) => {
      if (channel.label === 'fast') { peer.fast = channel; return; }
      peer.channel = channel;
      channel.onopen = () => net.onOpen(id);
      channel.onmessage = (e) => { const data = parse(e.data); if (data && peers.get(id) === peer) net.onMessage(id, data); };
      channel.onclose = () => { if (peers.get(id) === peer) drop(id); };
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' && peers.get(id) === peer) drop(id); };
    await pc.setRemoteDescription({ type: 'offer', sdp: offer });
    await pc.setLocalDescription(await pc.createAnswer());
    await gathered(pc);
    if (closed) return;
    await rpc('send_answer', { ...auth, p_player: id, p_offer: offer, p_answer: pc.localDescription.sdp });
  }

  net.poll = async () => {
    if (polling || closed) return;
    polling = true;
    try {
      const offers = await rpc('host_offers', auth);
      await Promise.all(offers.filter((o) => !peers.has(o.id) || peers.get(o.id).offer !== o.offer)
        .map((o) => accept(o.id, o.offer).catch(() => drop(o.id))));
    } finally { polling = false; }
  };
  net.connected = (id) => { const p = peers.get(id); return !!(p && p.channel && p.channel.readyState === 'open'); };
  net.send = (id, data) => { if (net.connected(id)) peers.get(id).channel.send(JSON.stringify(data)); };
  // lossy: 놓쳐도 다음 것이 곧 오는 화면 상태. 다시 보내느라 기다리지 않는 통로로 보낸다.
  net.broadcast = (data, lossy = false) => {
    const text = JSON.stringify(data);
    for (const { channel, fast } of peers.values()) {
      if (!channel || channel.readyState !== 'open') continue;
      const way = lossy && fast && fast.readyState === 'open' ? fast : channel;
      if (!(lossy && way.bufferedAmount > 100000)) way.send(text);
    }
  };
  net.close = () => { closed = true; for (const id of [...peers.keys()]) drop(id); };
  return net;
}

export function createGuestNet(rpc, auth) {
  let pc = null, channel = null, startedAt = 0, working = false, closed = false;
  const net = { onMessage: () => {}, onLost: () => {} };
  net.connected = () => !!(channel && channel.readyState === 'open');

  // 2초마다 불러도 된다: 연결되어 있으면 아무것도 하지 않는다.
  net.connect = async () => {
    if (closed || working || net.connected() || (pc && pc.connectionState !== 'failed' && Date.now() - startedAt < 12000)) return;
    working = true;
    try {
      if (pc) pc.close();
      const mine = pc = new RTCPeerConnection(RTC_SETUP);
      startedAt = Date.now();
      const ch = channel = mine.createDataChannel('game');
      const fast = mine.createDataChannel('fast', { ordered: false, maxRetransmits: 0 });
      ch.onmessage = fast.onmessage = (e) => { const data = parse(e.data); if (data && ch === channel) net.onMessage(data); };
      ch.onclose = () => { if (ch === channel && !closed) { startedAt = 0; channel = null; pc = null; net.onLost(); } };
      await mine.setLocalDescription(await mine.createOffer());
      await gathered(mine);
      await rpc('send_offer', { ...auth, p_offer: mine.localDescription.sdp });
      for (let i = 0; i < 20 && !closed && pc === mine; i++) {
        await new Promise((done) => setTimeout(done, 600));
        const answer = await rpc('get_answer', auth);
        if (answer && pc === mine) { await mine.setRemoteDescription({ type: 'answer', sdp: answer }); break; }
      }
    } finally { working = false; }
  };
  net.send = (data) => { if (net.connected()) channel.send(JSON.stringify(data)); };
  net.close = () => { closed = true; if (pc) pc.close(); pc = channel = null; };
  return net;
}
