import { Page, Act, go } from '@/workspace/ui';
export default function Missing() {
  return (
    <Page title="Page not found" subtitle="Check the address or return to your dashboard.">
      <Act label="Go to dashboard" onPress={() => go('/')} />
    </Page>
  );
}
