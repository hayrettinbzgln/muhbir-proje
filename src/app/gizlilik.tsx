import { LegalScreen } from '@/components/profile/legal-screen';
import { PRIVACY_POLICY } from '@/lib/legal-texts';

export default function GizlilikScreen() {
  return <LegalScreen text={PRIVACY_POLICY} />;
}
