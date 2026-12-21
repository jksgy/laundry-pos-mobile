export interface ElectronApi {
  ping: () => string;
}

declare global {
  interface Window {
    api: ElectronApi;
  }
}
