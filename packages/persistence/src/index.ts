import type { CampaignState } from "@tbrpg/engine";

export interface CampaignStore {
  loadCampaign(campaignId: string): Promise<CampaignState | null>;
  saveCampaign(campaign: CampaignState): Promise<void>;
  deleteCampaign?(campaignId: string): Promise<void>;
}

export class InMemoryCampaignStore implements CampaignStore {
  private campaigns = new Map<string, CampaignState>();

  async loadCampaign(campaignId: string): Promise<CampaignState | null> {
    return this.campaigns.get(campaignId) ?? null;
  }

  async saveCampaign(campaign: CampaignState): Promise<void> {
    this.campaigns.set(campaign.campaignId, campaign);
  }

  async deleteCampaign(campaignId: string): Promise<void> {
    this.campaigns.delete(campaignId);
  }
}


