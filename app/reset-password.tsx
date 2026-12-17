import React, { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { AccessFrame } from '@/workspace/Access';
import { T, Problem, Act } from '@/workspace/ui';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { LoginInput } from '@/components/ui/LoginInput';
import { openPasswordResetLink, updateRecoveredPassword } from '@/lib/passwordRecovery';

export default function ResetPassword() {
  const [checking, setChecking] = useState(true);
  const [ready, setReady] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [saving, setSaving] = useState(false);
  const [complete, setComplete] = useState(false);
  const [error, setError] = useState('');
  const url = Linking.useURL();
  useEffect(() => {
    if (!url) return;
    let cancelled = false;
    setChecking(true);
    void openPasswordResetLink(url)
      .then(() => {
        if (!cancelled) {
          setReady(true);
          setError('');
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setReady(false);
          setError(err instanceof Error ? err.message : 'Reset link could not be opened.');
        }
      })
      .finally(() => {
        if (!cancelled) setChecking(false);
      });
    return () => {
      cancelled = true;
    };
  }, [url]);
  useEffect(() => {
    if (!url) {
      setChecking(false);
      setError('Open the password reset link from your email.');
    }
  }, [url]);
  const submit = async () => {
    if (saving) return;
    if (password.length < 8) {
      setError('Use at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await updateRecoveredPassword(password);
      setComplete(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Password could not be updated.');
    } finally {
      setSaving(false);
    }
  };
  return (
    <AccessFrame title="Reset your password" subtitle="Choose a new password for your account.">
      {checking ? (
        <ActivityIndicator accessibilityLabel="Checking reset link" />
      ) : complete ? (
        <T>Password updated. You can now log in.</T>
      ) : ready ? (
        <>
          <LoginInput
            testID="reset-password"
            icon="lock-closed-outline"
            label="New password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            autoComplete="new-password"
            editable={!saving}
          />
          <LoginInput
            testID="reset-confirm"
            icon="lock-closed-outline"
            label="Confirm password"
            value={confirm}
            onChangeText={setConfirm}
            secureTextEntry
            autoComplete="new-password"
            editable={!saving}
            onSubmitEditing={submit}
          />
          <Act label="Update password" onPress={submit} busy={saving} />
        </>
      ) : null}
      <Problem error={error} />
      <Act label="Back to login" kind="quiet" onPress={() => router.replace('/login')} />
    </AccessFrame>
  );
}
