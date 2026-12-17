import { CameraView, useCameraPermissions } from 'expo-camera';
import { Act, Col, T } from './ui';
export default function Scanner({ onScan }: { onScan: (s: string) => void }) {
  const [permission, request] = useCameraPermissions();
  return permission?.granted ? (
    <CameraView style={{ height: 300 }} onBarcodeScanned={(e) => onScan(e.data)} />
  ) : (
    <Col>
      <T>Allow camera access to scan medicine barcodes or enter a barcode manually.</T>
      <Act label="Allow camera" onPress={request} />
    </Col>
  );
}
