import React, { useState } from 'react';
import { router } from 'expo-router';
import { View, Image } from 'react-native';
import * as Picker from 'expo-image-picker';
import { Upload, Save, ImageIcon, ArrowLeft } from 'lucide-react-native';
import { api, useGet, useJob, type Row } from './data';
import { Page, Col, useSpace, Panel, Fields, T, Act, Problem, Line, Status, type Spec } from './ui';
const contact: Spec[] = [
  ['name', 'Clinic name'],
  ['phone', 'Phone'],
  ['email', 'Email'],
  ['address', 'Address', 'area'],
  ['gstin', 'GSTIN'],
  ['drug_licence_number', 'Drug licence number'],
];
const footer: Spec = ['invoice_footer', 'Invoice footer', 'area'];
export function Profile({
  adminId,
  invoice = false,
  summary = false,
}: {
  adminId?: string;
  invoice?: boolean;
  summary?: boolean;
}) {
  const { c, subtle, width } = useSpace();
  const path = adminId ? '/admin/clinics/' + encodeURIComponent(adminId) + '/profile' : '/clinics/me';
  const query = useGet(path),
    job = useJob(),
    [edits, set] = useState<Row>({});
  const [editing, edit] = useState(false);
  const profile = { ...query.data, ...edits };
  const fields: Spec[] = summary
    ? [['phone', 'Customer Support Phone']]
    : adminId
      ? [
          ['name', 'Clinic Name *'],
          ['owner_name', 'Owner / Authorized Person Name *'],
          ['gstin', 'GSTIN'],
          ['drug_licence_number', 'Drug License Number'],
          ['phone', 'Contact Phone'],
          ['email', 'Email Address'],
          ['address', 'Registered Address', 'area'],
          ['invoice_footer', 'Invoice Footer (T&C)', 'area'],
        ]
      : invoice
        ? [footer, ['upi_vpa', 'UPI ID']]
        : contact;
  const images = adminId ? ['logo_url', 'signature_url'] : summary ? ['logo_url'] : [];
  async function choose(key: string) {
    const result = await Picker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      base64: true,
      quality: 0.8,
    });
    if (result.canceled) return;
    const asset = result.assets[0];
    if (!asset.base64) throw Error('Unable to read this image.');
    const limit = adminId ? 500 * 1024 : 750000;
    if ((asset.fileSize ?? Math.floor(asset.base64.replace(/=+$/, '').length * 0.75)) > limit)
      throw Error(
        adminId ? 'Image is too large. Max 500KB allowed.' : 'Select a smaller image under 750 KB.',
      );
    if (adminId && !/^(iVBOR|UklGR|\/9j\/)/.test(asset.base64))
      throw Error('Use a PNG, JPEG, or WebP image.');
    const mime = asset.base64.startsWith('iVBOR')
      ? 'image/png'
      : asset.base64.startsWith('UklGR')
        ? 'image/webp'
        : 'image/jpeg';
    set({ ...edits, [key]: 'data:' + mime + ';base64,' + asset.base64 });
  }
  async function submit() {
    const payload: Row = {};
    for (const [key] of fields) payload[key] = String(profile[key] ?? '').trim();
    for (const key of images) if (adminId || key in edits) payload[key] = profile[key] || null;
    if (adminId && !payload.owner_name) throw Error('Owner Name is required');
    if (adminId && payload.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email))
      throw Error('Invalid email');
    if ('name' in payload && !payload.name) throw Error('Enter the clinic name.');
    await api.put(path, payload);
  }
  const form = (
    <Status query={query}>
      <Panel style={{ width: '100%', alignSelf: 'center' }}>
        {summary && (
          <>
            <Line>
              {!!profile.logo_url && (
                <Image
                  source={{ uri: profile.logo_url }}
                  style={{ width: 48, height: 48, borderRadius: 12 }}
                />
              )}
              <T bold size={18}>
                {profile.name}
              </T>
            </Line>
            <Line>
              <T size={12} bold>
                Customer support phone
              </T>
              <T muted>{profile.phone || '—'}</T>
              <Act
                compact
                kind="quiet"
                label={editing ? 'Cancel' : 'Edit'}
                onPress={() => {
                  edit(!editing);
                  set({});
                }}
              />
            </Line>
            <T muted bold size={12}>
              LEGAL IDENTITY (LOCKED)
            </T>
            <Line>
              <T size={12}>Owner / license holder</T>
              <T muted>{profile.owner_name || '—'}</T>
            </Line>
            <Line>
              <T size={12}>GST number</T>
              <T muted>{profile.gstin || '—'}</T>
            </Line>
            <Line>
              <T size={12}>Drug license</T>
              <T muted>{profile.drug_licence_number || '—'}</T>
            </Line>
            <Line>
              <T size={12}>Registered address</T>
              <T muted>{profile.address || '—'}</T>
            </Line>
          </>
        )}
        {images.length > 0 && (
          <Line style={{ alignItems: 'stretch' }}>
            {images.map((key) => (
              <Col key={key} style={{ flexBasis: width >= 1024 ? '45%' : '100%', flexGrow: 1 }}>
                {adminId && (
                  <T muted size={13} bold>
                    {key === 'logo_url' ? 'CLINIC LOGO' : 'AUTHORIZED SIGNATURE'}
                  </T>
                )}
                <Line>
                  {adminId && !profile[key] && (
                    <View
                      style={{
                        width: 70,
                        height: 70,
                        backgroundColor: subtle,
                        borderColor: c.border,
                        borderWidth: 1,
                        borderRadius: 8,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {key === 'logo_url' ? (
                        <ImageIcon color={c.text.secondary} size={26} />
                      ) : (
                        <T muted size={11}>
                          No signature
                        </T>
                      )}
                    </View>
                  )}
                  {!summary && !!profile[key] && (
                    <Image
                      source={{ uri: profile[key] }}
                      resizeMode="contain"
                      style={{ width: 100, height: 70 }}
                    />
                  )}
                  <Act
                    label={
                      adminId
                        ? key === 'logo_url'
                          ? 'Upload Logo'
                          : 'Upload Signature'
                        : key === 'logo_url'
                          ? 'Change logo'
                          : 'Change signature'
                    }
                    icon={Upload}
                    kind="outline"
                    onPress={() => job.run(() => choose(key))}
                  />
                  {!!profile[key] && (
                    <Act label="Remove" kind="quiet" onPress={() => set({ ...edits, [key]: null })} />
                  )}
                </Line>
              </Col>
            ))}
          </Line>
        )}
        {(!summary || editing) && (
          <Fields
            spec={fields}
            values={profile}
            set={(v) => set({ ...edits, ...Object.fromEntries(fields.map(([k]) => [k, v[k]])) })}
          />
        )}
        <Problem error={job.error} />
        <Line>
          {adminId && <Act label="Cancel" kind="outline" onPress={() => router.replace('/admin/clinics')} />}
          {(!summary || editing || Object.keys(edits).length > 0) && (
            <Act
              label={adminId ? 'Save Profile Changes' : summary ? 'Save changes' : 'Save settings'}
              icon={Save}
              busy={job.pending}
              disabled={!Object.keys(edits).length}
              onPress={() =>
                job.run(submit, 'Settings saved', () => {
                  set({});
                  edit(false);
                  if (adminId) router.replace('/admin/clinics');
                })
              }
            />
          )}
        </Line>
      </Panel>
    </Status>
  );
  return summary ? (
    form
  ) : (
    <Page
      title={invoice ? 'Invoice settings' : adminId ? 'Edit Clinic Profile' : 'Clinic settings'}
      actions={
        adminId ? (
          <Act
            icon={ArrowLeft}
            only
            kind="quiet"
            label="Back to clinics"
            onPress={() => router.replace('/admin/clinics')}
          />
        ) : undefined
      }
      subtitle={
        invoice
          ? 'Manage the details shown on your invoices.'
          : adminId
            ? 'Manage locked legal and business identity fields'
            : 'Keep your business and contact details up to date.'
      }
    >
      {form}
    </Page>
  );
}
