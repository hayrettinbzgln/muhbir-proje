import { LegalScreen } from '@/components/profile/legal-screen';
import { TERMS_OF_USE } from '@/lib/legal-texts';

export default function KosullarScreen() {
  return <LegalScreen text={TERMS_OF_USE} />;
}
