import type { FeatureActivityStore } from '../activity/types.js';
import type { LiveChatTokens } from '../chats/types.js';
import type { Config } from '../config/types.js';
import type { FeatureChatStore } from '../featureChats/types.js';
import type { Documents } from '../documents/types.js';
import type { Tracker, TrackerProject } from '../linear/types.js';
import type { PersonalSettingsStore } from '../personal/types.js';
import type { LiveSettings } from '../settings/types.js';

export type Deps = { config: Config; settings: LiveSettings; chats: LiveChatTokens; featureChats: FeatureChatStore; activity: FeatureActivityStore; personal: PersonalSettingsStore; docs: Documents; tracker: Tracker; now: () => Date };
// identifier is the feature key: the P-ID of an old "<ID> <name>/" folder, else the Linear slugId
export type Feature = TrackerProject & { identifier: string; folder: string | null; files: string[]; status: string | null };
