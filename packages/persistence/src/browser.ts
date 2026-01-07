import type { CampaignState } from "@tbrpg/engine";
import type { CampaignStore } from "./index";

export type LocalStorageCampaignStoreOptions = {
  keyPrefix?: string;
  storage?: Storage;
};

export class LocalStorageCampaignStore implements CampaignStore {
  private readonly keyPrefix: string;
  private readonly storage: Storage;

  constructor(opts?: LocalStorageCampaignStoreOptions) {
    this.keyPrefix = opts?.keyPrefix ?? "tbrpg:campaign:";
    this.storage = opts?.storage ?? globalThis.localStorage;
  }

  private key(campaignId: string) {
    return `${this.keyPrefix}${campaignId}`;
  }

  async loadCampaign(campaignId: string): Promise<CampaignState | null> {
    const raw = this.storage.getItem(this.key(campaignId));
    if (!raw) return null;
    return JSON.parse(raw) as CampaignState;
  }

  async saveCampaign(campaign: CampaignState): Promise<void> {
    this.storage.setItem(this.key(campaign.campaignId), JSON.stringify(campaign));
  }

  async deleteCampaign(campaignId: string): Promise<void> {
    this.storage.removeItem(this.key(campaignId));
  }
}


