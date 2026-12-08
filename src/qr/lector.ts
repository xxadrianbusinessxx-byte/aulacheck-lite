// Lector QR reemplazable: la UI solo conoce iniciar/detener y un callback.
import QrScanner from 'qr-scanner';

export interface Lector {
  detener(): void;
}

export async function hayCamara(): Promise<boolean> {
  try {
    return await QrScanner.hasCamera();
  } catch {
    return false;
  }
}

export async function iniciarLector(video: HTMLVideoElement, alLeer: (texto: string) => void): Promise<Lector> {
  const lector = new QrScanner(video, (r) => alLeer(r.data), {
    preferredCamera: 'environment',
    highlightScanRegion: true,
    maxScansPerSecond: 8,
    returnDetailedScanResult: true,
  });
  await lector.start();
  return {
    detener() {
      lector.stop();
      lector.destroy();
    },
  };
}
