export type Settings = {
  docsUrl: string;
  docsToken: string;
  linearApiKey: string;
  githubToken: string;
  teams: string[];
  engineers: string[];
  tdrFolder: string;
  teamRules: string; // path of the team rules document in the flow docs project; '' = none
  flowAgentUrl: string; // Studio chat address of the Flow agent; '' until set
  gateSecret: string;
  legacyChatsImported: boolean;
  updatedBy: string | null;
  updatedAt: string | null;
};

export type SettingsInput = {
  docsUrl: string;
  teams: string[];
  engineers: string[];
  tdrFolder?: string; // undefined = keep the stored value; '' clears it
  teamRules?: string; // undefined = keep the stored value; '' clears it
  flowAgentUrl?: string; // undefined = keep the stored value; '' clears it
  docsToken?: string;
  linearApiKey?: string;
  githubToken?: string;
};

export type StoredValue = {
  docsUrl: string;
  docsToken: string;
  linearApiKey: string;
  githubToken: string;
  teams: string[];
  engineers: string[];
  tdrFolder: string;
  teamRules: string;
  flowAgentUrl: string;
  gateSecret: string;
  legacyChatsImported: boolean; // the JFLOW_CONFIG chat clients are imported once, so a revoked one stays revoked
};

export type StoredRow = { value: StoredValue; updatedBy: string; updatedAt: Date };

export type SettingsStore = {
  load(): Promise<StoredRow | null>;
  save(value: StoredValue, by: string, at: Date): Promise<void>;
  claimFirstEngineer(email: string, at: Date): Promise<boolean>;
};

export type LegacySettings = { engineers?: string[]; gateSecret?: string };

export type LiveSettings = {
  get(): Settings;
  save(input: SettingsInput, by: string): Promise<Settings>;
  claimFirstEngineer(email: string): Promise<boolean>;
  markLegacyChatsImported(): Promise<void>;
};
