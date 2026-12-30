import React, { useState, useEffect, type ReactNode } from 'react';
import { View, ScrollView, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withRepeat,
  cancelAnimation,
} from 'react-native-reanimated';
import {
  Store,
  User,
  CheckCircle2,
  ShieldCheck,
  ArrowUpRight,
  ArrowRight,
  Square,
  SquareCheck,
} from 'lucide-react-native';
import { router, Redirect, useLocalSearchParams } from 'expo-router';
import { useGlassPreferences } from '@/components/glass/LiquidGlass';
import { Interaction } from './Interaction';
import { PrivacyLinks } from './PrivacyLinks';
import { LoginInput } from '@/components/ui/LoginInput';
import { sendPasswordReset } from '@/lib/passwordRecovery';
import { useAuthStore } from '@/stores/authStore';
import { signIn, startSession, home, paymentDestination } from './session';
import { api, useJob, type Row } from './data';
import {
  Field,
  Panel,
  Act,
  Line,
  Col,
  T,
  ThemeSwitch,
  Fields,
  Problem,
  useSpace,
  Reveal,
  type Spec,
} from './ui';

function Illustration() {
  const { width: w, height } = useSpace(),
    phone = w <= 800,
    h = phone ? 210 : Math.max(320, Math.min(height * 0.46, 480));
  const { reduceMotion } = useGlassPreferences();
  const slide = useSharedValue(0),
    breathe = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      slide.value = 0;
      breathe.value = 0;
      return;
    }
    breathe.value = withRepeat(
      withTiming(1, { duration: 4500, easing: Easing.inOut(Easing.ease) }),
      -1,
      true,
    );
    let next = 1;
    const timer = setInterval(() => {
      slide.value = withTiming(next, { duration: 400 });
      next = 1 - next;
    }, 2000);
    return () => {
      clearInterval(timer);
      cancelAnimation(slide);
      cancelAnimation(breathe);
    };
  }, [reduceMotion]);
  const first = useAnimatedStyle(() => ({
    opacity: 1 - slide.value,
    transform: [{ translateY: -4 * breathe.value }],
  }));
  const second = useAnimatedStyle(() => ({ opacity: slide.value }));
  const float = useAnimatedStyle(() => ({
    opacity: 1 - slide.value,
    transform: [{ translateY: -6 * breathe.value }, { rotate: 3 * breathe.value - 2 + 'deg' }],
  }));
  const products = require('../../assets/images/login-medical-products-realistic.png');
  const size = phone ? (w <= 360 ? 62 : 76) : w < 1050 ? 125 : 160;
  return (
    <View
      style={
        phone
          ? { position: 'absolute', bottom: -14, right: 0, width: w <= 360 ? 155 : 190, height: h }
          : { alignSelf: 'center', width: '100%', maxWidth: 460, height: h, marginVertical: 12 }
      }
    >
      <Animated.Image
        source={require('../../assets/images/login-pharmacist-realistic.png')}
        resizeMode="contain"
        style={[{ width: '100%', height: h }, first]}
      />
      <Animated.Image
        source={products}
        resizeMode="contain"
        style={[
          { position: 'absolute', width: size, height: size, bottom: '9%', right: phone ? '4%' : '-4%' },
          float,
        ]}
      />
      <Animated.Image
        source={products}
        resizeMode="contain"
        style={[{ position: 'absolute', width: '100%', height: h }, second]}
      />
    </View>
  );
}
export function AccessFrame({
  children,
  title,
  subtitle,
}: {
  children: ReactNode;
  title: string;
  subtitle: string;
}) {
  const { width: w, height, c } = useSpace(),
    phone = w <= 800,
    ins = useSafeAreaInsets();
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ flex: 1, backgroundColor: c.background }}
      contentContainerStyle={{ flexGrow: 1, flexDirection: phone ? 'column' : 'row' }}
    >
      <View
        style={{
          flexShrink: 0,
          height: phone ? 245 + ins.top : undefined,
          minHeight: phone ? undefined : 720,
          width: phone ? '100%' : '50%',
          paddingHorizontal: phone ? 22 : w <= 1050 ? 32 : 48,
          paddingTop: (phone ? 24 : 40) + ins.top,
          paddingBottom: phone ? 0 : 28,
          overflow: 'hidden',
          backgroundColor: '#2457E6',
        }}
      >
        <Line>
          <View
            style={{
              borderWidth: 1.5,
              borderColor: '#FFFFFFB3',
              borderRadius: 8,
              width: 33,
              height: 33,
              alignItems: 'center',
            }}
          >
            <T color="white" size={22}>
              ✚
            </T>
          </View>
          <T bold color="white" size={phone ? 20 : 23}>
            Nexsyrus
          </T>
        </Line>
        <Col style={{ gap: phone ? 12 : 14, marginTop: phone ? 26 : 50, flex: 1 }}>
          <T bold color="#D7E3FF" size={phone ? 8 : 10} style={{ letterSpacing: 1.7 }}>
            CARE STARTS HERE
          </T>
          <T
            bold
            size={phone ? (w <= 360 ? 25 : 30) : Math.max(34, Math.min(w * 0.034, 54))}
            color="#fff"
            style={{
              letterSpacing: phone ? -1 : -2,
              lineHeight: phone ? 35 : Math.max(41, Math.min(w * 0.04, 64)),
            }}
          >
            {'Your pharmacy.\nIn good hands.'}
          </T>
          {!phone && (
            <T color="#E2EAFF" size={13} style={{ zIndex: 1 }}>
              Billing, stock, and everyday care. Together.
            </T>
          )}
          {!phone && (
            <View style={{ flexGrow: 1, justifyContent: 'center' }}>
              <Illustration />
            </View>
          )}
        </Col>
        {phone ? (
          <Illustration />
        ) : (
          <Line
            style={{
              justifyContent: 'space-between',
              paddingTop: 16,
              borderTopWidth: 1,
              borderColor: '#FFFFFF40',
            }}
          >
            <T color="#D7E3FF" bold size={9} style={{ letterSpacing: 1.3 }}>
              MADE FOR YOUR EVERYDAY CARE
            </T>
            <ArrowUpRight size={18} color="white" />
          </Line>
        )}
      </View>
      <View
        style={{
          flex: 1,
          minHeight: phone ? height - 245 - ins.top : 720,
          padding: phone ? (w <= 360 ? 20 : 26) : 36,
          paddingBottom: 24 + ins.bottom,
        }}
      >
        <Line style={{ justifyContent: phone ? 'space-between' : 'flex-end' }}>
          <ShieldCheck color={c.text.secondary} size={15} />
          <T muted size={12}>
            Secure workspace
          </T>
          <ThemeSwitch />
        </Line>
        <View style={{ flexGrow: 1, justifyContent: 'center' }}>
          <Reveal
            style={{
              width: '100%',
              maxWidth: phone ? 420 : 360,
              alignSelf: 'center',
              paddingVertical: phone ? 28 : 40,
              gap: 16,
            }}
          >
            <Col style={{ gap: 6, marginBottom: 12 }}>
              <T bold size={phone ? 27 : 29}>
                {title}
              </T>
              <T muted>{subtitle}</T>
            </Col>
            {children}
          </Reveal>
        </View>
        <Line style={{ justifyContent: 'center' }}>
          <ShieldCheck size={15} color={c.text.secondary} />
          <T muted size={11}>
            Your pharmacy. Connected.
          </T>
        </Line>
      </View>
    </ScrollView>
  );
}
export function Login() {
  const { c } = useSpace(),
    auth = useAuthStore(),
    job = useJob();
  const { paymentReturn } = useLocalSearchParams<{ paymentReturn?: string }>();
  const [email, setEmail] = useState(''),
    [password, setPassword] = useState(''),
    [remember, setRemember] = useState(true),
    [reset, setReset] = useState(false),
    [sent, setSent] = useState(false),
    [signup, setSignup] = useState(false);
  if (auth.isAuthenticated)
    return (
      <Redirect
        href={
          auth.locked
            ? { pathname: '/pin', params: { paymentReturn } }
            : (paymentDestination(paymentReturn) ?? home())
        }
      />
    );
  if (signup) return <Register simple cancel={() => setSignup(false)} />;
  const submit = () =>
    job.run(async () => {
      if (!/^\S+@\S+\.\S+$/.test(email.trim())) throw Error('Enter a valid email address.');
      if (reset) {
        await sendPasswordReset(email.trim());
        setSent(true);
        return;
      }
      if (!password) throw Error('Enter your password.');
      await signIn(email.trim(), password, remember);
    });
  const label = reset ? 'Send reset link' : 'Login';
  return (
    <AccessFrame
      title={reset ? 'Forgot password?' : 'Welcome back'}
      subtitle={
        reset ? 'Enter your email to receive a password reset link.' : 'Sign in to your assigned workspace.'
      }
    >
      <LoginInput
        testID="login-email"
        label="Email address"
        icon="mail-outline"
        value={email}
        onChangeText={(v) => {
          setEmail(v);
          setSent(false);
        }}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        placeholder="you@pharmacy.com"
        onSubmitEditing={reset ? submit : undefined}
      />
      {!reset && (
        <LoginInput
          testID="login-password"
          label="Password"
          icon="lock-closed-outline"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="current-password"
          placeholder="Enter your password"
          onSubmitEditing={submit}
        />
      )}
      <Line style={{ justifyContent: 'space-between' }}>
        {!reset && (
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: remember }}
            onPress={() => setRemember(!remember)}
          >
            <Line>
              {remember ? (
                <SquareCheck size={17} color={c.primary} />
              ) : (
                <Square size={17} color={c.text.secondary} />
              )}
              <T size={12}>Remember me</T>
            </Line>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setReset(!reset);
            setSent(false);
            job.clear();
          }}
        >
          <T bold color={c.primary} size={12}>
            {reset ? 'Back to login' : 'Forgot password?'}
          </T>
        </Pressable>
      </Line>
      {sent && (
        <T color={c.success}>If an account exists for this email, a password reset link is on its way.</T>
      )}
      <Problem error={job.error} />
      <Interaction
        label={label}
        testID="login-submit"
        fill="login"
        fillColor="#2457e6"
        disabled={job.pending}
        onPress={submit}
        style={{
          borderWidth: 1.5,
          borderColor: c.primary,
          borderRadius: 10,
          minHeight: 48,
          backgroundColor: '#fff',
          justifyContent: 'center',
          alignItems: 'center',
          opacity: job.pending ? 0.55 : 1,
        }}
      >
        {(active) => (
          <Line>
            <T bold color={active ? '#fff' : '#1b1b1b'}>
              {job.pending ? 'Please wait…' : label}
            </T>
            <ArrowRight color={active ? '#fff' : '#1b1b1b'} size={17} />
          </Line>
        )}
      </Interaction>
      <Line
        style={{
          justifyContent: 'center',
          borderTopWidth: 1,
          borderColor: c.border,
          paddingTop: 24,
          marginTop: 8,
        }}
      >
        <T size={13} muted>
          New to Nexsyrus?
        </T>
        <Pressable accessibilityRole="button" onPress={() => setSignup(true)}>
          <T bold color={c.primary} size={13}>
            Create an account ↗
          </T>
        </Pressable>
      </Line>
      <PrivacyLinks />
    </AccessFrame>
  );
}
const details: Spec[] = [
  ['clinic_name', 'Clinic Name *'],
  ['slug', 'Subdomain Slug *'],
  ['phone', 'Business Phone *'],
  ['gstin', 'GSTIN (Optional)'],
  ['drug_licence_number', 'Drug License (Optional)'],
];
const user: Spec[] = [
  ['full_name', 'Full Name *'],
  ['email', 'Email Address *'],
  ['password', 'Password *', 'password'],
];
export function Register({ simple = false, cancel }: { simple?: boolean; cancel?: () => void }) {
  const { c, phone, width } = useSpace(),
    insets = useSafeAreaInsets();
  const [fields, set] = useState<Row>(simple ? {} : { gstin: '', drug_licence_number: '' }),
    [step, next] = useState(1),
    job = useJob();
  const login = cancel ?? (() => router.replace('/login'));
  const spec = simple ? [user[0], details[0], user[1], details[2], user[2]] : step === 1 ? details : user;
  const submit = () =>
    job.run(async () => {
      for (const [k, n] of spec)
        if (n.includes('*') && !fields[k]?.trim()) throw Error(n.replace(' *', '') + ' is required');
      if (!simple && fields.clinic_name.trim().length < 3)
        throw Error('Clinic name must be at least 3 characters');
      if (!(simple ? /^[6-9]\d{9}$/ : /^\d{10}$/).test(fields.phone))
        throw Error('Enter a valid 10-digit phone number.');
      if (!simple && !/^[a-z0-9-]{3,}$/.test(fields.slug))
        throw Error('Use at least 3 lowercase letters, digits or hyphens for the slug.');
      if (!simple && step === 1) {
        next(2);
        return;
      }
      if (!simple && fields.full_name.trim().length < 2) throw Error('Full name required');
      if (!/^\S+@\S+\.\S+$/.test(fields.email.trim())) throw Error('Valid email required');
      if (fields.password.length < 8) throw Error('Use at least eight characters for the password.');
      const { data } = await api.post('/auth/register', fields);
      if (simple && data.data?.session) await startSession(data.data.session);
      else next(3);
    });
  if (simple)
    return (
      <AccessFrame
        title={step === 3 ? 'Check your email' : 'Create account'}
        subtitle={
          step === 3 ? 'Confirm your address if required, then sign in.' : 'Set up your pharmacy workspace.'
        }
      >
        {step !== 3 && (
          <>
            <Fields spec={spec} values={fields} set={set} />
            <Problem error={job.error} />
            <Act label="Create account" busy={job.pending} onPress={submit} />
          </>
        )}
        <Act kind="quiet" label="Back to sign in" onPress={login} />
        <PrivacyLinks />
      </AccessFrame>
    );
  const fieldsFor = (items: Spec[]) =>
    items.map(([key, label]) => (
      <Field
        key={key}
        style={{
          flexGrow: 1,
          flexBasis: step === 1 && key !== 'clinic_name' ? '43%' : '100%',
        }}
        label={key === 'email' ? 'Email Address (Login ID) *' : label}
        value={fields[key] ?? ''}
        onChange={(value) => set((current) => ({ ...current, [key]: value }))}
        secureTextEntry={key === 'password'}
        keyboardType={key === 'email' ? 'email-address' : key === 'phone' ? 'phone-pad' : 'default'}
        placeholder={key === 'slug' ? 'my-pharmacy' : undefined}
        onSubmitEditing={submit}
      />
    ));
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{
        alignItems: 'center',
        paddingHorizontal: phone ? 16 : 24,
        paddingTop: insets.top + 32,
        paddingBottom: insets.bottom + 32,
      }}
    >
      <Col style={{ width: '100%', maxWidth: 576, gap: 30 }}>
        <Col style={{ alignItems: 'center', gap: 5 }}>
          <T size={30} bold color={c.primary}>
            Medical POS
          </T>
          <T muted>Set up your pharmacy workspace</T>
        </Col>
        <Line style={{ justifyContent: 'center', gap: 0, flexWrap: 'nowrap' }}>
          {[Store, User, CheckCircle2].map((Icon, i) => {
            const color = step <= i ? c.border : i === 2 ? c.success : c.primary;
            return (
              <React.Fragment key={i}>
                {i > 0 && (
                  <View
                    style={{ width: Math.min(64, (width - 160) / 2), height: 4, backgroundColor: color }}
                  />
                )}
                <View
                  style={{
                    borderWidth: 2,
                    borderRadius: 20,
                    width: 40,
                    height: 40,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: step <= i ? c.surface : i === 2 ? c.successLight : c.primaryLight,
                    borderColor: color,
                  }}
                >
                  <Icon size={20} color={step <= i ? c.text.secondary : color} />
                </View>
              </React.Fragment>
            );
          })}
        </Line>
        <Panel style={{ padding: phone ? 18 : 32 }}>
          <Reveal side key={step} style={{ gap: 18 }}>
            {step === 3 ? (
              <Col style={{ alignItems: 'center', gap: 16 }}>
                <CheckCircle2 size={54} color={c.success} />
                <T bold size={24}>
                  Workspace Ready!
                </T>
                <T muted style={{ textAlign: 'center' }}>
                  Your pharmacy workspace is ready. If email confirmation is required, use the link in your
                  inbox before signing in.
                </T>
                <Act label="Go to Login Screen" style={{ width: '100%' }} onPress={login} />
              </Col>
            ) : (
              <>
                <T bold size={18}>
                  {step === 1 ? 'Pharmacy details' : 'Your details'}
                </T>
                <Line style={{ gap: 16, alignItems: 'flex-end' }}>{fieldsFor(spec)}</Line>
                <Problem error={job.error} />
                <Line>
                  {step === 2 && (
                    <Act
                      kind="outline"
                      label="Back"
                      disabled={job.pending}
                      style={{ flex: 1 }}
                      onPress={() => next(1)}
                    />
                  )}
                  <Act
                    label={step === 1 ? 'Continue' : 'Create workspace'}
                    busy={job.pending}
                    onPress={submit}
                    style={{ flex: 2, minHeight: 56 }}
                  />
                </Line>
              </>
            )}
          </Reveal>
          <PrivacyLinks />
        </Panel>
      </Col>
    </ScrollView>
  );
}
