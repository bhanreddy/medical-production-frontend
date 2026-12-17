import type { ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Plus, ShieldCheck } from 'lucide-react-native';
import { T, Panel, Line, useSpace } from './ui';
export function AuthFrame({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { c, phone } = useSpace();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingVertical: 32,
          paddingHorizontal: phone ? 16 : 24,
          gap: 30,
          justifyContent: 'space-between',
        }}
      >
        <Line>
          <View
            style={{
              width: 34,
              height: 34,
              backgroundColor: c.primary,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Plus color={c.text.inverse} size={24} />
          </View>
          <T size={16} bold>
            Nexsyrus
          </T>
        </Line>
        <Panel
          style={{ width: '100%', maxWidth: 460, alignSelf: 'center', padding: phone ? 20 : 32, gap: 12 }}
        >
          <T color={c.primary} size={12} bold>
            Your pharmacy workspace
          </T>
          <T bold size={24}>
            {title}
          </T>
          <T muted style={{ marginBottom: 10 }}>
            {subtitle}
          </T>
          {children}
        </Panel>
        <Line style={{ justifyContent: 'space-between' }}>
          <T size={12} muted>
            Nexsyrus
          </T>
          <Line>
            <ShieldCheck color={c.text.secondary} size={14} />
            <T muted size={12}>
              Secure account access
            </T>
          </Line>
        </Line>
      </ScrollView>
    </SafeAreaView>
  );
}
