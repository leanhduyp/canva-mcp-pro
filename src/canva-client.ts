import { LiveCanvaClient, LiveCanvaClientOptions } from "./canva/live-client.js";

export * from "./canva/index.js";

/**
 * Default Canva client facade — strictly live (returns AUTH_REQUIRED without credentials).
 * Tests and explicit offline demos must explicitly instantiate MockCanvaClient.
 */
export class CanvaClient extends LiveCanvaClient {
  constructor(options: LiveCanvaClientOptions = {}) {
    super(options);
  }
}
