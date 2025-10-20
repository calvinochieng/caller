// Global variables
let localPeerConnection;
let remoteAudio = document.getElementById('remoteAudio');
let localStream;
let websocket;
let localUserId;
let pendingIceCandidates = [];
let currentPeerId = null;
let pendingIncomingCaller = null;
let pendingOffer = null;
let isInCall = false; // Track if user is currently in a call
let callStartTime = null;
let callTimerInterval = null;
let callConnectionMonitor = null;

// Sound control
const sounds = {
  ringtone: document.getElementById('ringtoneAudio'),
  outgoing: document.getElementById('outgoingAudio'),
  endCall: document.getElementById('endCallAudio')
};

function playSound(soundName) {
  const sound = sounds[soundName];
  if (sound) {
    sound.currentTime = 0;
    sound.play().catch(e => console.log('Error playing sound:', e));
  }
}

function stopSound(soundName) {
  const sound = sounds[soundName];
  if (sound) {
    sound.pause();
    sound.currentTime = 0;
  }
}

function stopAllSounds() {
  Object.values(sounds).forEach(sound => {
    if (sound) {
      sound.pause();
      sound.currentTime = 0;
    }
  });
}

// Sound settings management
const soundSettings = {
  volume: parseFloat(localStorage.getItem('callSoundVolume') || '0.7'),
  muted: localStorage.getItem('callSoundMuted') === 'true'
};

function updateSoundVolume(volume) {
  soundSettings.volume = volume;
  localStorage.setItem('callSoundVolume', volume);
  Object.values(sounds).forEach(sound => {
    if (sound) {
      sound.volume = soundSettings.muted ? 0 : volume;
    }
  });
}

function toggleSoundMute() {
  soundSettings.muted = !soundSettings.muted;
  localStorage.setItem('callSoundMuted', soundSettings.muted);
  
  // Update the mute button icon
  const soundToggle = document.getElementById('soundToggle');
  if (soundToggle) {
    const icon = soundToggle.querySelector('.material-icons');
    if (icon) {
      icon.textContent = soundSettings.muted ? 'volume_off' : 'volume_up';
    }
    soundToggle.title = soundSettings.muted ? 'Unmute sounds' : 'Mute sounds';
  }
  
  // Update all sound volumes
  Object.values(sounds).forEach(sound => {
    if (sound) {
      sound.volume = soundSettings.muted ? 0 : soundSettings.volume;
    }
  });
}

// Initialize sound volumes
Object.values(sounds).forEach(sound => {
  if (sound) {
    sound.volume = soundSettings.muted ? 0 : soundSettings.volume;
  }
});

// Periodic presence updates
let presenceUpdateInterval;
function startPresenceUpdates() {
  // Update presence every 30 seconds
  presenceUpdateInterval = setInterval(refreshCallLog, 30000);
}

function stopPresenceUpdates() {
  if (presenceUpdateInterval) {
    clearInterval(presenceUpdateInterval);
    presenceUpdateInterval = null;
  }
}

// Profile persistence (localStorage)
const STORAGE_PROFILE_KEY = 'zeroCallProfile';

function saveProfile(profile) {
  try { localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile)); } catch {}
}

// Expose reset to UI
function resetCallState() {
  hideIncomingCall();
  hideCallStatus();
  resetSignaling({ keepStream: true });
  addCallLog({ message: 'Signaling reset' });
}

// Call status UI helpers
function showCallStatus(peerId, text = 'Calling...') {
  const sheet = document.getElementById('callStatus');
  const peerEl = document.getElementById('callStatusPeer');
  const textEl = document.getElementById('callStatusText');
  const timerEl = document.getElementById('callTimer');
  if (peerEl) peerEl.textContent = peerId || 'Peer';
  if (textEl) textEl.textContent = text;
  if (timerEl) {
    timerEl.textContent = '';
    timerEl.style.opacity = text.includes('Connect') ? '1' : '0';
  }
  if (sheet) sheet.classList.remove('hidden');
}

function setCallStatus(text, state = '') {
  const textEl = document.getElementById('callStatusText');
  if (textEl) textEl.textContent = text;
  updateCallActionButton(state || text.toLowerCase());
}

function startCallTimer() {
  if (callTimerInterval) {
    console.log('Timer already running, skipping start');
    return; // Don't start if already running
  }
  callStartTime = Date.now();
  const timerEl = document.getElementById('callTimer');
  const statusSheet = document.getElementById('callStatus');
  console.log('Starting call timer...', {
    timerElement: timerEl ? 'Found' : 'NOT FOUND',
    statusSheet: statusSheet ? (statusSheet.classList.contains('hidden') ? 'Hidden' : 'Visible') : 'NOT FOUND',
    connectionState: localPeerConnection ? localPeerConnection.connectionState : 'No connection'
  });
  
  // Ensure call status is visible
  if (statusSheet && statusSheet.classList.contains('hidden')) {
    console.warn('Call status sheet is hidden, cannot show timer');
  }
  
  // Immediately show 00:00
  if (timerEl) {
    timerEl.textContent = '00:00';
    timerEl.style.display = 'block';
    timerEl.style.opacity = '1';
  }
  
  callTimerInterval = setInterval(() => {
    if (!callStartTime) return;
    const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
    const minutes = Math.floor(elapsed / 60);
    const seconds = elapsed % 60;
    const timerEl = document.getElementById('callTimer');
    if (timerEl) {
      timerEl.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    }
  }, 1000);
}

function stopCallTimer() {
  if (callTimerInterval) {
    clearInterval(callTimerInterval);
    callTimerInterval = null;
  }
  if (callConnectionMonitor) {
    clearInterval(callConnectionMonitor);
    callConnectionMonitor = null;
  }
  callStartTime = null;
  const timerEl = document.getElementById('callTimer');
  if (timerEl) timerEl.textContent = '';
}

function startConnectionMonitor() {
  // Monitor connection state and ensure timer starts when connected
  if (callConnectionMonitor) {
    clearInterval(callConnectionMonitor);
  }
  
  console.log('Starting connection monitor...');
  let checkCount = 0;
  
  callConnectionMonitor = setInterval(() => {
    checkCount++;
    if (checkCount > 20) {
      // Stop checking after 20 seconds
      clearInterval(callConnectionMonitor);
      callConnectionMonitor = null;
      console.log('Connection monitor stopped (timeout)');
      return;
    }
    
    if (localPeerConnection && localPeerConnection.connectionState === 'connected' && !callTimerInterval) {
      console.log(`[Monitor] Connection detected as connected, starting timer (check #${checkCount})`);
      startCallTimer();
      clearInterval(callConnectionMonitor);
      callConnectionMonitor = null;
    }
  }, 500);
}

function cancelOutgoingCall() {
  if (!currentPeerId) return;
  // Notify the callee that call was cancelled
  if (websocket && websocket.readyState === WebSocket.OPEN) {
    websocket.send(JSON.stringify({
      type: 'call_cancelled',
      target_id: currentPeerId,
      sender_id: localUserId
    }));
  }
  addCallLog({ message: `Cancelled call to ${currentPeerId}`, peerId: currentPeerId, type: 'cancelled' });
  hangUp();
}

function hideCallStatus() {
  const sheet = document.getElementById('callStatus');
  if (sheet) sheet.classList.add('hidden');
  stopCallTimer();
}

function minimizeCall() {
  const sheet = document.getElementById('callStatus');
  if (sheet) sheet.classList.add('hidden');
  // TODO: Could add a minimized floating indicator here
}

// Reset signaling state (queues, offers, connection)
function resetSignaling(options = { keepStream: true }) {
  try {
    pendingIceCandidates = [];
    pendingOffer = null;
    pendingIncomingCaller = null;
    if (localPeerConnection) {
      try { localPeerConnection.ontrack = null; } catch {}
      try { localPeerConnection.onicecandidate = null; } catch {}
      try { localPeerConnection.onconnectionstatechange = null; } catch {}
      try { localPeerConnection.close(); } catch {}
    }
    localPeerConnection = null;
    if (!options.keepStream && localStream) {
      try { localStream.getTracks().forEach(t => t.stop()); } catch {}
      localStream = null;
    }
    if (remoteAudio && remoteAudio.srcObject) {
      try { remoteAudio.srcObject.getTracks().forEach(t => t.stop()); } catch {}
      remoteAudio.srcObject = null;
    }
  } catch {}
}

// Incoming call UI helpers
function showIncomingCall(callerId) {
  // Start playing ringtone
  playSound('ringtone');
  
  pendingIncomingCaller = callerId;
  const sheet = document.getElementById('incomingCall');
  const callerEl = document.getElementById('incomingCallerId');
  if (callerEl) callerEl.textContent = callerId || 'Unknown';
  if (sheet) {
    sheet.classList.remove('hidden');
    // Add keyboard support for incoming call
    document.addEventListener('keydown', handleIncomingCallKeyboard);
  }
}

function hideIncomingCall() {
  const sheet = document.getElementById('incomingCall');
  if (sheet) sheet.classList.add('hidden');
  document.removeEventListener('keydown', handleIncomingCallKeyboard);
}

function handleIncomingCallKeyboard(e) {
  const sheet = document.getElementById('incomingCall');
  if (!sheet || sheet.classList.contains('hidden')) return;
  
  if (e.key === 'Enter') {
    e.preventDefault();
    acceptIncomingCall();
  } else if (e.key === 'Escape') {
    e.preventDefault();
    declineIncomingCall();
  }
}

function acceptIncomingCall() {
  // Stop ringtone when call is accepted
  stopSound('ringtone');
  
  // Prefer the stored offer for proper WebRTC flow
  const offer = pendingOffer;
  const callerId = pendingIncomingCaller;
  pendingOffer = null;
  pendingIncomingCaller = null;
  hideIncomingCall();
  if (!offer || !offer.type || offer.type !== 'offer') {
    // Fallback: no stored offer, start as callee (will create own PC and wait for real offer)
    return startCall(callerId, false);
  }
  (async () => {
    try {
      // Make sure any stale connection is cleared but keep mic if present
      resetSignaling({ keepStream: true });
      if (!localStream) {
        localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      }
      if (!localPeerConnection) {
        localPeerConnection = new RTCPeerConnection({
          iceServers: [
            { urls: 'stun:stun.l.google.com:19302' },
            { urls: 'stun:stun1.l.google.com:19302' }
          ]
        });
        localStream.getTracks().forEach(track => localPeerConnection.addTrack(track, localStream));
        localPeerConnection.ontrack = (event) => {
          if (event.streams && event.streams[0]) {
            remoteAudio.srcObject = event.streams[0];
          } else {
            if (!remoteAudio.srcObject) remoteAudio.srcObject = new MediaStream();
            event.track.onunmute = () => remoteAudio.srcObject.addTrack(event.track);
          }
        };
        localPeerConnection.onicecandidate = (event) => {
          if (event.candidate) {
            console.log('[Callee] Sending ICE candidate:', event.candidate.type);
            websocket.send(JSON.stringify({
              type: 'candidate',
              candidate: event.candidate,
              target_id: offer.sender_id,
              sender_id: localUserId
            }));
          } else {
            console.log('[Callee] ICE gathering complete');
          }
        };
        localPeerConnection.oniceconnectionstatechange = () => {
          const iceState = localPeerConnection.iceConnectionState;
          console.log('[Callee] ICE connection state:', iceState);
        };
        
        localPeerConnection.onconnectionstatechange = () => {
          const st = localPeerConnection.connectionState;
          console.log('[Callee] Connection state:', st);
          if (st === 'connected') {
            setCallStatus('Connected');
            startCallTimer();
          }
          if (st === 'disconnected' || st === 'failed' || st === 'closed') hangUp();
        };
      }
      currentPeerId = offer.sender_id || callerId || currentPeerId;
      showCallStatus(currentPeerId, 'Answering...');
      await localPeerConnection.setRemoteDescription(new RTCSessionDescription(offer));
      // Flush queued ICE if any
      if (pendingIceCandidates.length) {
        for (const c of pendingIceCandidates) {
          try { await localPeerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch {}
        }
        pendingIceCandidates = [];
      }
      const answer = await localPeerConnection.createAnswer();
      await localPeerConnection.setLocalDescription(answer);
      const answerMessage = {
        ...localPeerConnection.localDescription.toJSON(),
        target_id: offer.sender_id,
        sender_id: localUserId
      };
      console.log('[Callee] Sending answer:', answerMessage);
      websocket.send(JSON.stringify(answerMessage));
      addCallLog({ message: `Answered ${currentPeerId}`, peerId: currentPeerId, direction: 'in', type: 'answer' });
      
      // Start monitoring for connection and timer
      startConnectionMonitor();
    } catch (e) {
      console.error('Error accepting incoming call:', e);
      alert('Could not accept the call.');
      hideCallStatus();
    }
  })();
}

function declineIncomingCall() {
  // Stop any ongoing sounds immediately
  stopAllSounds();
  
  if (pendingIncomingCaller) {
    // Notify caller that call was declined - send with high priority
    if (websocket && websocket.readyState === WebSocket.OPEN) {
      websocket.send(JSON.stringify({
        type: 'call_declined',
        target_id: pendingIncomingCaller,
        sender_id: localUserId,
        priority: 'high'
      }));
    }
    addCallLog({ message: `Declined call from ${pendingIncomingCaller}`, peerId: pendingIncomingCaller, type: 'declined', direction: 'in' });
  }
  
  // Immediate cleanup
  pendingIncomingCaller = null;
  pendingOffer = null;
  hideIncomingCall();
  // Clear any queued candidates and reset state
  resetSignaling({ keepStream: true });
  
  // Hide any remaining UI elements immediately
  const callStatus = document.getElementById('callStatus');
  if (callStatus) callStatus.classList.add('hidden');
}

// Try to infer a peer identifier when missing (prefer numbers in the message)
function inferPeerId(log) {
  if (log?.peerId) return log.peerId;
  const msg = String(log?.message || '');
  // Match phone-like patterns (e.g., 0700 123 456 or +1-555-123-4567)
  const m = msg.match(/(\+?\d[\d\s\-]{4,}\d)/);
  if (m) return m[1].replace(/[\s\-]/g, '');
  return null;
}

function normalizeId(id) {
  return String(id || '').trim().replace(/[\s\-]/g, '');
}

function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

// Human-friendly time formatter
function timeAgo(date) {
  const now = new Date();
  const diff = Math.floor((now - date) / 1000); // seconds
  if (diff < 5) return 'now';
  if (diff < 60) return `${diff}s ago`;
  const m = Math.floor(diff / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 7) return `${d}d ago`;
  // Fallback to date string for older entries
  return date.toLocaleString();
}

// UI helpers for settings modal and profile card
function updateProfileCardVisibility() {
  const profile = loadProfile();
  const card = document.querySelector('.profile-card');
  if (!card) return;
  if (profile?.userId) {
    card.classList.add('hidden');
  } else {
    card.classList.remove('hidden');
  }
}

function openSettings() {
  const modal = document.getElementById('settingsModal');
  const input = document.getElementById('settings-user-id');
  const profile = loadProfile();
  if (profile?.userId) input.value = profile.userId; else input.value = '';
  modal.classList.remove('hidden');
  setTimeout(() => input.focus(), 0);
}

function closeSettings() {
  const modal = document.getElementById('settingsModal');
  modal.classList.add('hidden');
}

function saveSettings() {
  const input = document.getElementById('settings-user-id');
  const val = (input.value || '').trim();
  if (!val) {
    alert('Please enter your ID.');
    return;
  }
  // Save profile
  saveProfile({ userId: val, online: false });
  // Reflect into main input and hide profile card
  const mainInput = document.getElementById('user-id');
  if (mainInput) mainInput.value = val;
  updateProfileCardVisibility();
  closeSettings();
  // Connect immediately
  connectWebSocket();
}

// IndexedDB setup for call logs
const dbName = 'callLogsDB';
const dbVersion = 1;

async function initIndexedDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = event => {
      const db = event.target.result;
      if (!db.objectStoreNames.contains('logs')) {
        db.createObjectStore('logs', { keyPath: 'id', autoIncrement: true });
      }
    };
    request.onsuccess = event => resolve(event.target.result);
    request.onerror = event => reject(event.target.error);
  });
}

function addCallLog(logEntry) {
  initIndexedDB().then(db => {
    const tx = db.transaction('logs', 'readwrite');
    const store = tx.objectStore('logs');
    store.add({ ...logEntry, timestamp: new Date() });
    tx.oncomplete = () => loadCallLogs();
  }).catch(err => console.error('Error adding call log:', err));
}

async function loadCallLogs() {
  initIndexedDB().then(db => {
    const tx = db.transaction('logs', 'readonly');
    const store = tx.objectStore('logs');
    const req = store.getAll();
    req.onsuccess = e => {
      const logs = e.target.result || [];
      logs.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
      const list = document.getElementById('call-log');
      list.innerHTML = '';

      // Collect unique peer IDs present in logs
      const peerIds = Array.from(new Set(logs.map(l => l.peerId).filter(Boolean)));

      const render = (presenceMap = {}) => {
        list.innerHTML = '';
        logs.forEach(log => {
          const li = document.createElement('li');
          li.className = 'log-item';
          const inferredId = inferPeerId(log);
          const isSelf = inferredId && normalizeId(inferredId) === normalizeId(localUserId);
          if (inferredId && !isSelf) {
            li.classList.add('clickable');
            li.onclick = () => startCall(inferredId, true);
          }

          const row = document.createElement('div');
          row.className = 'log-row';

          const left = document.createElement('div');
          left.className = 'log-left';

          // Call type icon
          const iconContainer = document.createElement('div');
          iconContainer.className = 'call-type-icon';
          const icon = document.createElement('span');
          icon.className = 'material-icons';
          
          // Determine icon and color based on call type and direction
          if (log.type === 'missed') {
            icon.textContent = 'phone_missed';
            iconContainer.classList.add('missed');
          } else if (log.type === 'declined') {
            icon.textContent = log.direction === 'in' ? 'call_received' : 'call_made';
            iconContainer.classList.add('declined');
          } else if (log.type === 'cancelled') {
            icon.textContent = 'phone_disabled';
            iconContainer.classList.add('cancelled');
          } else if (log.direction === 'in') {
            icon.textContent = 'call_received';
            iconContainer.classList.add('incoming');
          } else if (log.direction === 'out') {
            icon.textContent = 'call_made';
            iconContainer.classList.add('outgoing');
          } else {
            icon.textContent = 'call';
            iconContainer.classList.add('default');
          }
          
          iconContainer.appendChild(icon);
          left.appendChild(iconContainer);

          // Presence dot
          if (log.peerId) {
            const dot = document.createElement('span');
            const online = presenceMap[log.peerId] === true;
            dot.className = 'presence-dot ' + (online ? 'online' : 'offline');
            dot.title = online ? 'Online' : 'Offline';
            left.appendChild(dot);
          }

          const main = document.createElement('div');
          main.className = 'log-main';

          const title = document.createElement('div');
          title.className = 'log-title';
          title.textContent = inferredId || (log.peerId || 'Unknown');

          const sub = document.createElement('div');
          sub.className = 'log-sub';
          const when = timeAgo(new Date(log.timestamp));
          sub.textContent = when + (log.message ? ` · ${log.message}` : '');

          main.appendChild(title);
          main.appendChild(sub);

          left.appendChild(main);

          const right = document.createElement('div');
          right.className = 'log-right';
          const callBtn = document.createElement('button');
          callBtn.className = 'btn icon mini-call-btn';
          callBtn.title = 'Call';
          callBtn.innerHTML = '<span class="material-icons">call</span>';
          const id = inferredId;
          const selfBtn = id && normalizeId(id) === normalizeId(localUserId);
          const isOnline = presenceMap[id] === true;
          
          if (selfBtn) {
            callBtn.classList.add('disabled');
            callBtn.title = 'This is your number';
            callBtn.disabled = true;
          } else if (!isOnline) {
            callBtn.classList.add('offline');
            callBtn.title = 'User is offline';
            callBtn.disabled = true;
          } else {
            callBtn.onclick = () => { if (id) startCall(id, true); };
          }
          // prevent bubbling to li onclick
          callBtn.addEventListener('click', (e) => e.stopPropagation());
          right.appendChild(callBtn);

          row.appendChild(left);
          row.appendChild(right);
          li.appendChild(row);
          list.appendChild(li);
        });
      };

      if (peerIds.length) {
        const url = new URL('/presence', window.location.origin);
        url.searchParams.set('ids', peerIds.join(','));
        fetch(url.toString())
          .then(r => r.json())
          .then(render)
          .catch(() => render({}));
      } else {
        render({});
      }
    };
  }).catch(err => console.error('Error loading call logs:', err));
}

function resolveWebSocketUrl(userId) {
  try {
    // Always use the same protocol (ws/wss) as the page (http/https)
    const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const host = window.location.host;
    
    // Development fallback
    if (!host) {
      if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
        return `ws://localhost:5590/ws/${encodeURIComponent(userId)}`;
      }
      return `ws://192.168.100.5:5590/ws/${encodeURIComponent(userId)}`;
    }
    
    // Production URL (will use wss:// when on https://)
    return `${protocol}://${host}/ws/${encodeURIComponent(userId)}`;
  } catch (error) {
    console.error('Error resolving WebSocket URL:', error);
    // Default to secure WebSocket in production
    return `wss://${window.location.host}/ws/${encodeURIComponent(userId)}`;
  }
}

async function connectWebSocket() {
  localUserId = document.getElementById('user-id').value.trim();
  if (!localUserId) {
    openSettings();
    return;
  }

  if (websocket) websocket.close();
  const wsUrl = resolveWebSocketUrl(localUserId);
  websocket = new WebSocket(wsUrl);

  websocket.onopen = () => {
    const status = document.getElementById('connection-status');
    status.textContent = 'Online';
    status.classList.remove('offline');
    status.classList.add('online');
    addCallLog({ message: `Connected as ${localUserId}` });
    saveProfile({ userId: localUserId, online: true });
    startPresenceUpdates(); // Start periodic presence updates
  };

  websocket.onmessage = async (event) => {
    const data = JSON.parse(event.data);
    console.log('WS <=', data);

    if (data.type === 'user_busy') {
      // Handle busy notification
      stopSound('outgoing');
      addCallLog({ 
        message: `${data.target_id} is busy in another call`, 
        peerId: data.target_id, 
        type: 'busy',
        direction: 'out'
      });
      setCallStatus('User Busy');
      cleanupCall();
      playSound('endCall');
      return;
    }

    if (data.type === 'incoming_call') {
      // Check if we're already in a call
      if (isInCall) {
        // Send busy notification back to caller
        websocket.send(JSON.stringify({
          type: 'user_busy',
          target_id: data.caller_id,
          sender_id: localUserId
        }));
        return;
      }
      
      // Just a notification, actual offer will come separately
      console.log('[Incoming] Notification from', data.caller_id);
      addCallLog({ message: `Incoming call from ${data.caller_id}`, peerId: data.caller_id, direction: 'in', type: 'incoming'});
      // Don't show incoming call yet - wait for offer
      return;
    }

    if (data.type === 'call_cancelled' || data.type === 'cancel' || data.type === 'call_terminated' || data.type === 'call_declined') {
      // Immediately stop all sounds
      stopAllSounds();
      
      // Call was ended by the other party
      const wasConnected = localPeerConnection && localPeerConnection.connectionState === 'connected';
      
      // Immediate cleanup of resources
      if (localPeerConnection) {
        localPeerConnection.close();
        localPeerConnection = null;
      }
      
      const message = data.type === 'call_declined' ? `${data.sender_id} declined the call` :
        wasConnected ? `${data.sender_id} ended the call` : 
        `${data.sender_id} cancelled the call`;
      const type = data.type === 'call_declined' ? 'declined' :
        wasConnected ? 'ended' : 'cancelled';
      
      addCallLog({ 
        message: message, 
        peerId: data.sender_id, 
        type: type, 
        direction: 'in' 
      });
      
      // Immediately clean up and hide UI
      hideIncomingCall();
      if (localPeerConnection) {
        localPeerConnection.close();
        localPeerConnection = null;
      }
      if (localStream) {
        localStream.getTracks().forEach(t => t.stop());
        localStream = null;
      }
      if (remoteAudio.srcObject) {
        remoteAudio.srcObject.getTracks().forEach(t => t.stop());
        remoteAudio.srcObject = null;
      }
      setCallStatus(wasConnected ? 'Call Ended' : 'Call Cancelled');
      hideCallStatus();
      return;
    }

    if (data.type === 'call_declined') {
      // Callee declined the call
      stopSound('outgoing'); // Stop the outgoing call sound
      addCallLog({ message: `${data.sender_id} declined your call`, peerId: data.sender_id, type: 'declined', direction: 'out' });
      setCallStatus('Declined');
      hangUp(); // Remove delay - make it instant
      return;
    }

    if (data.type === 'offer') {
      // Defer processing until user accepts. Store offer.
      console.log('[Incoming] Offer received from', data.sender_id);
      // Ensure clean state to receive this call
      resetSignaling({ keepStream: true });
      pendingOffer = data;
      pendingIncomingCaller = data.sender_id;
      showIncomingCall(data.sender_id);
      return;
    }

    if (data.type === 'answer') {
      console.log('[Caller] Received answer from', data.sender_id);
      if (!localPeerConnection) {
        console.error('[Caller] No peer connection to receive answer!');
        return;
      }
      console.log('[Caller] Setting remote description...');
      await localPeerConnection.setRemoteDescription(new RTCSessionDescription(data));
      console.log('[Caller] Remote description set successfully');
      setCallStatus('Connecting...', 'ringing');
      if (pendingIceCandidates.length) {
        console.log(`[Caller] Flushing ${pendingIceCandidates.length} queued ICE candidates`);
        for (const c of pendingIceCandidates) {
          try { await localPeerConnection.addIceCandidate(new RTCIceCandidate(c)); } catch (e) { console.error('Flush ICE error:', e); }
        }
        pendingIceCandidates = [];
      }
      return;
    }

    if (data.type === 'candidate') {
      const candidate = data.candidate;
      console.log('[ICE] Received candidate from', data.sender_id, 'type:', candidate.type);
      if (!localPeerConnection || !localPeerConnection.remoteDescription) {
        pendingIceCandidates.push(candidate);
        console.log('[ICE] Queued candidate (pc not ready). Queue size:', pendingIceCandidates.length);
      } else {
        try { 
          await localPeerConnection.addIceCandidate(new RTCIceCandidate(candidate));
          console.log('[ICE] Candidate added successfully');
        }
        catch (e) { console.error('[ICE] Error adding candidate:', e); }
      }
      return;
    }
  };

  websocket.onclose = () => {
    const status = document.getElementById('connection-status');
    status.textContent = 'Disconnected';
    status.classList.remove('online');
    status.classList.add('offline');
    if (localPeerConnection) hangUp();
    const p = loadProfile() || { userId: localUserId };
    saveProfile({ ...p, online: false });
  };

  websocket.onerror = (e) => {
    console.error('WebSocket error', e);
    alert('WebSocket error. Ensure the server is running.');
  };
}

async function checkUserAvailability(userId) {
  try {
    const url = new URL('/presence', window.location.origin);
    url.searchParams.set('ids', userId);
    const response = await fetch(url.toString());
    const presenceData = await response.json();
    return presenceData[userId] === true;
  } catch (error) {
    console.error('Error checking user availability:', error);
    return false;
  }
}

async function startCall(calleeId, isCaller = true) {
  const calleeInput = document.getElementById('callee-id');
  const targetId = calleeId || calleeInput.value.trim();
  if (!targetId) {
    showDialer();
    setTimeout(() => calleeInput.focus(), 0);
    return;
  }
  // Prevent calling own number
  if (normalizeId(targetId) === normalizeId(localUserId)) {
    alert('You cannot call your own number.');
    return;
  }
  
  // Check if we're already in a call
  if (isInCall) {
    alert('Please end your current call before starting a new one.');
    return;
  }

  // Check if user is available before starting call
  if (isCaller) {
    const isAvailable = await checkUserAvailability(targetId);
    if (!isAvailable) {
      addCallLog({ 
        message: `${targetId} is offline`, 
        peerId: targetId, 
        type: 'failed',
        direction: 'out'
      });
      alert(`${targetId} is currently offline and cannot receive calls.`);
      return;
    }
  }

  try {
    // Check if mediaDevices is supported
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Your browser does not support audio calls. Please use a modern browser like Chrome or Firefox.');
    }

    try {
      localStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    } catch (mediaError) {
      if (mediaError.name === 'NotAllowedError' || mediaError.name === 'PermissionDeniedError') {
        throw new Error('Please allow microphone access to make calls. Click the camera icon in your browser\'s address bar to change permissions.');
      } else if (mediaError.name === 'NotFoundError' || mediaError.name === 'DevicesNotFoundError') {
        throw new Error('No microphone found. Please connect a microphone and try again.');
      } else {
        throw new Error('Could not access microphone: ' + mediaError.message);
      }
    }

    localPeerConnection = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' },
        // Add a free TURN server for reliable connectivity
        {
          urls: 'turn:openrelay.metered.ca:80',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        },
        {
          urls: 'turn:openrelay.metered.ca:443',
          username: 'openrelayproject',
          credential: 'openrelayproject'
        }
      ],
      iceCandidatePoolSize: 10
    });

    localStream.getTracks().forEach(track => localPeerConnection.addTrack(track, localStream));

    localPeerConnection.ontrack = (event) => {
      if (event.streams && event.streams[0]) {
        remoteAudio.srcObject = event.streams[0];
      } else {
        if (!remoteAudio.srcObject) remoteAudio.srcObject = new MediaStream();
        event.track.onunmute = () => remoteAudio.srcObject.addTrack(event.track);
      }
    };

    localPeerConnection.onicecandidate = (event) => {
      if (event.candidate) {
        console.log('[Caller] Sending ICE candidate:', event.candidate.type);
        websocket.send(JSON.stringify({
          type: 'candidate',
          candidate: event.candidate,
          target_id: targetId,
          sender_id: localUserId
        }));
      } else {
        console.log('[Caller] ICE gathering complete');
      }
    };

    localPeerConnection.oniceconnectionstatechange = () => {
      const iceState = localPeerConnection.iceConnectionState;
      console.log('[Caller] ICE connection state:', iceState);
      
      // Add better handling of ICE connection states
      switch (iceState) {
        case 'checking':
          setCallStatus('Connecting...');
          break;
        case 'connected':
        case 'completed':
          console.log('[ICE] Connection established');
          break;
        case 'failed':
          console.error('[ICE] Connection failed - trying to restart ICE');
          localPeerConnection.restartIce();
          break;
        case 'disconnected':
          console.warn('[ICE] Connection lost - checking for recovery');
          // Wait briefly to see if connection recovers
          setTimeout(() => {
            if (localPeerConnection?.iceConnectionState === 'disconnected') {
              console.error('[ICE] Connection did not recover');
              endCurrentCall();
            }
          }, 5000);
          break;
      }
    };
    
    localPeerConnection.onconnectionstatechange = () => {
      const st = localPeerConnection.connectionState;
      console.log('[Caller] Connection state:', st);
      if (st === 'connected') {
        // Stop outgoing call sound when connected
        stopSound('outgoing');
        isInCall = true; // Set busy state when call connects
        
        addCallLog({ message: `Call connected with ${targetId}`, peerId: targetId, type: 'connected' });
        setCallStatus('Connected', 'connected');
        startCallTimer();
      }
      if (st === 'disconnected' || st === 'failed' || st === 'closed') {
        isInCall = false; // Clear busy state when call ends
        hangUp();
      }
    };

    currentPeerId = targetId;
    
    // Update UI to show ringing state and play outgoing call sound
    setCallStatus('Calling...', 'ringing');
    playSound('outgoing');
    
    // Set a timeout for unanswered calls
    const callTimeout = setTimeout(() => {
      if (localPeerConnection && localPeerConnection.connectionState !== 'connected') {
        addCallLog({ 
          message: `No answer from ${targetId}`, 
          peerId: targetId, 
          type: 'missed',
          direction: 'out'
        });
        endCurrentCall();
      }
    }, 30000); // 30 second timeout
    
    // Store the timeout so we can clear it if the call is answered or cancelled
    window.currentCallTimeout = callTimeout;
    
    if (isCaller) {
      // Notify callee to show incoming UI
      websocket.send(JSON.stringify({ type: 'incoming_call', caller_id: localUserId, target_id: targetId }));
      showCallStatus(targetId, 'Calling...');
      const offer = await localPeerConnection.createOffer();
      await localPeerConnection.setLocalDescription(offer);
      const offerMessage = {
        ...localPeerConnection.localDescription.toJSON(),
        target_id: targetId,
        sender_id: localUserId
      };
      console.log('[Caller] Sending offer:', offerMessage);
      websocket.send(JSON.stringify(offerMessage));
      addCallLog({ message: `Calling ${targetId}...`, peerId: targetId, direction: 'out', type: 'attempt' });
      
      // Start monitoring for connection and timer
      startConnectionMonitor();
    } else {
      showCallStatus(targetId, 'Answering...');
      addCallLog({ message: `Answering ${targetId}...`, peerId: targetId, direction: 'in', type: 'answer' });
    }
  } catch (err) {
    console.error('Error starting call:', err);
    stopSound('outgoing'); // Stop any ongoing sounds
    
    // Show user-friendly error message
    alert(err.message || 'Could not start the call. Please check your microphone permissions.');
    
    // Log the failed attempt
    if (targetId) {
      addCallLog({ 
        message: `Call failed: ${err.message}`, 
        peerId: targetId, 
        type: 'failed',
        direction: 'out'
      });
    }
    
    // Clean up any partial setup
    hideCallStatus();
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    if (localPeerConnection) {
      localPeerConnection.close();
      localPeerConnection = null;
    }
    currentPeerId = null;
  }
}

function updateCallActionButton(state) {
  const button = document.getElementById('callActionButton');
  const icon = document.getElementById('callActionIcon');
  const label = document.getElementById('callActionLabel');
  
  if (!button || !icon || !label) return;
  
  switch (state) {
    case 'ringing':
      button.className = 'call-action-btn cancel';
      icon.textContent = 'close';
      label.textContent = 'Cancel';
      button.title = 'Cancel call';
      break;
    case 'connected':
      button.className = 'call-action-btn end';
      icon.textContent = 'call_end';
      label.textContent = 'End Call';
      button.title = 'End call';
      break;
    default:
      button.className = 'call-action-btn end';
      icon.textContent = 'call_end';
      label.textContent = 'End Call';
      button.title = 'End call';
  }
}

function endCurrentCall() {
  // 1. Immediately stop all sounds and UI feedback
  stopAllSounds();
  hideIncomingCall();
  hideCallStatus();

  const wasConnected = localPeerConnection?.connectionState === 'connected';
  
  // 2. Clean up peer connection immediately
  if (localPeerConnection) {
    // Close media streams first
    if (localStream) {
      localStream.getTracks().forEach(t => t.stop());
      localStream = null;
    }
    if (remoteAudio?.srcObject) {
      remoteAudio.srcObject.getTracks().forEach(t => t.stop());
      remoteAudio.srcObject = null;
    }
    
    // Close and cleanup connection
    localPeerConnection.ontrack = null;
    localPeerConnection.onicecandidate = null;
    localPeerConnection.onconnectionstatechange = null;
    localPeerConnection.close();
    localPeerConnection = null;
  }

  // 3. Send termination signal with high priority
  if (currentPeerId && websocket?.readyState === WebSocket.OPEN) {
    websocket.send(JSON.stringify({
      type: wasConnected ? 'call_terminated' : 'cancel',
      priority: 'high',
      target_id: currentPeerId,
      sender_id: localUserId,
      immediate: true
    }));

    // Log the appropriate message
    addCallLog({ 
      message: wasConnected ? `Call ended with ${currentPeerId}` : `Cancelled call to ${currentPeerId}`,
      peerId: currentPeerId, 
      type: wasConnected ? 'ended' : 'cancelled',
      direction: 'out'
    });
  }
  
  // 4. Final cleanup
  stopCallTimer();
  currentPeerId = null;
  pendingIceCandidates = [];

  // Clear any pending timeouts
  if (window.currentCallTimeout) {
    clearTimeout(window.currentCallTimeout);
    window.currentCallTimeout = null;
  }

  // Clear busy state
  isInCall = false;

  // 5. Play end call sound after cleanup
  playSound('endCall');
}

function cleanupCall() {
  stopCallTimer();
  // Stop all call sounds and play end call sound
  stopAllSounds();
  playSound('endCall');
  
  // Clear any pending call timeout
  if (window.currentCallTimeout) {
    clearTimeout(window.currentCallTimeout);
    window.currentCallTimeout = null;
  }
  
  pendingIceCandidates = [];
  if (localPeerConnection) {
    localPeerConnection.close();
    localPeerConnection = null;
  }
  if (localStream) {
    localStream.getTracks().forEach(t => t.stop());
    localStream = null;
  }
  if (remoteAudio.srcObject) {
    remoteAudio.srcObject.getTracks().forEach(t => t.stop());
    remoteAudio.srcObject = null;
  }
  
  currentPeerId = null;
  setCallStatus('Ended');
  hideCallStatus(); // Remove delay - make it instant
}

window.addEventListener('load', () => {
  loadCallLogs();
  const profile = loadProfile();
  if (profile?.userId) {
    const userInput = document.getElementById('user-id');
    userInput.value = profile.userId;
    // Auto-connect by default if a number was registered previously
    // Attempt only after a short tick so DOM is ready
    setTimeout(() => connectWebSocket(), 0);
    updateProfileCardVisibility();
  } else {
    // Prompt for ID if not registered yet
    updateProfileCardVisibility();
    openSettings();
  }

  document.getElementById('user-id').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') connectWebSocket();
  });
  document.getElementById('callee-id').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') startCall();
  });

  // Close dialer with Escape
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hideDialer();
  });
});

// Dialer sheet controls
function showDialer() {
  const sheet = document.getElementById('dialerSheet');
  if (!sheet) return;
  sheet.classList.remove('hidden');
  const input = document.getElementById('callee-id');
  setTimeout(() => input && input.focus(), 0);
}

function hideDialer() {
  const sheet = document.getElementById('dialerSheet');
  if (!sheet) return;
  sheet.classList.add('hidden');
}

// Dial pad helpers
function dialAppend(char) {
  const input = document.getElementById('callee-id');
  input.value = (input.value || '') + String(char);
}

function dialBackspace() {
  const input = document.getElementById('callee-id');
  input.value = (input.value || '').slice(0, -1);
}

function dialClear() {
  const input = document.getElementById('callee-id');
  input.value = '';
}
