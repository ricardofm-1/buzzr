"use strict";
/* Network configuration.
   STUN finds each device's public address; TURN relays the traffic when two devices can't reach each other
   directly (mobile data, CGNAT, guest Wi-Fi). PeerJS's own free TURN servers no longer exist, so Buzzr uses Metered.
   These TURN credentials ship to every browser: that is how Metered's client credentials work. If they are abused,
   rotate them in the Metered dashboard and update them here. */
const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  { urls: 'stun:stun.relay.metered.ca:80' },
  {
    urls: [
      'turn:global.relay.metered.ca:80',
      'turn:global.relay.metered.ca:80?transport=tcp',
      'turn:global.relay.metered.ca:443',
      'turns:global.relay.metered.ca:443?transport=tcp'
    ],
    username: '4fab8f352d79d5fcf8678fe4',
    credential: 'F/hJGDXt2n5ywo17'
  }
];
const PEER_OPTIONS = { config: { iceServers: ICE_SERVERS } };
