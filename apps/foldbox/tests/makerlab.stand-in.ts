/** The MakerLab host as mount.scenarios.ts drives it: connected, and keeping what it is sent. In
 *  the other two builds it is what the app gets there, a host that is never one. */
export const MAKERLAB = process.env.FOLDBOX_BUILD === 'makerlab';
/** What the host was sent, oldest first. */
export const sent: any[] = [];

export const isEmbedded = () => MAKERLAB;
export const initMakerlab = async () => (MAKERLAB ? {} : null);
export const isReady = () => MAKERLAB;
export const can = () => MAKERLAB;
export const sdkExport = async (options: unknown) => {
  sent.push(options);
  return { success: true };
};
export const isExportCancelled = () => false;
export const needsUpdate = () => false;
export const sdkToast = async () => {};
