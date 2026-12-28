import type { AppBskyActorDefs } from '@atcute/bluesky';

export const e2eProfiles: AppBskyActorDefs.ProfileViewDetailed[] = [
  { did: 'did:plc:mock', handle: 'test.bsky.social', displayName: 'Test' },
  { did: 'did:plc:e2e-sync', handle: 'e2e-sync.bsky.social' },
  { did: 'did:plc:z72i7hdynmk6r22z27h6tvur', handle: 'bsky.app', displayName: 'Bluesky' },
  { did: 'did:plc:jay', handle: 'jay.bsky.social' },
  { did: 'did:plc:paul', handle: 'paul.bsky.social' },
];
