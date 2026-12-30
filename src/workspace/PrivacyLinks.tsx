import React, { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { T, useSpace } from './ui';

const pages = [
  ['Privacy policy', 'https://nex-med-pos.pages.dev/privacy'],
  ['Delete account', 'https://nex-med-pos.pages.dev/delete-account'],
] as const;

export function PrivacyLinks() {
  const { c } = useSpace();
  const [fallback, setFallback] = useState('');
  async function open(url: string) {
    setFallback('');
    try {
      await Linking.openURL(url);
    } catch {
      setFallback(url);
    }
  }
  return (
    <View style={{ width: '100%', alignItems: 'center' }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 18 }}>
        {pages.map(([label, url]) => (
          <Pressable
            key={url}
            accessibilityRole="link"
            accessibilityLabel={label}
            accessibilityHint="Opens the MedPOS support website"
            onPress={() => open(url)}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4 }}
          >
            <T size={13} bold color={c.primary} style={{ textDecorationLine: 'underline' }}>
              {label}
            </T>
          </Pressable>
        ))}
      </View>
      {!!fallback && <T size={13}>Open {fallback} in a browser or contact nexsyrus@gmail.com.</T>}
    </View>
  );
}
