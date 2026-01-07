import type { CampaignState } from "@tbrpg/engine";
import type { CampaignStore } from "./index";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

export type FileCampaignStoreOptions = {
  directory: string;
  fileExtension?: string;
};

export class FileCampaignStore implements CampaignStore {
  private readonly directory: string;
  private readonly ext: string;

  constructor(opts: FileCampaignStoreOptions) {
    this.directory = opts.directory;
    this.ext = (opts.fileExtension ?? ".json").startsWith(".") ? (opts.fileExtension ?? ".json") : `.${opts.fileExtension}`;
  }

  private pathFor(campaignId: string) {
    return join(this.directory, `${campaignId}${this.ext}`);
  }

  async loadCampaign(campaignId: string): Promise<CampaignState | null> {
    try {
      const raw = await readFile(this.pathFor(campaignId), "utf8");
      return JSON.parse(raw) as CampaignState;
    } catch (err: any) {
      if (err?.code === "ENOENT") return null;
      throw err;
    }
  }

  async saveCampaign(campaign: CampaignState): Promise<void> {
    await mkdir(this.directory, { recursive: true });
    await writeFile(this.pathFor(campaign.campaignId), JSON.stringify(campaign, null, 2), "utf8");
  }

  async deleteCampaign(campaignId: string): Promise<void> {
    try {
      await rm(this.pathFor(campaignId));
    } catch (err: any) {
      if (err?.code === "ENOENT") return;
      throw err;
    }
  }
}


