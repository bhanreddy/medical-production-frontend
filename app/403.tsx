import { ArrowLeft } from 'lucide-react-native';
import { Interaction } from '@/workspace/Interaction';
import { AuthFrame } from '@/workspace/AuthFrame';
import { Line, T, useSpace } from '@/workspace/ui';

export default function Forbidden() {
  const { c } = useSpace();
  return (
    <AuthFrame title="Access restricted" subtitle="Your account does not have permission to open this page.">
      <Interaction label="Return to your workspace" href="/" activeStyle={{ opacity: 0.8 }}>
        <Line style={{ minHeight: 44 }}>
          <ArrowLeft color={c.primary} size={16} />
          <T bold color={c.primary}>
            Return to your workspace
          </T>
        </Line>
      </Interaction>
    </AuthFrame>
  );
}
