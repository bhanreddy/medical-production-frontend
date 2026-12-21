import React, { useState } from 'react';
import { View } from 'react-native';
import {useWork} from '../work/context';
import { Download, Plus, Upload } from 'lucide-react-native';
import { Act, Badge, Col, Dialog, Field, Line, Page, Pager, Panel, Problem, Status, T, Tabs, grow } from '../ui';
import { notify, useDelay, useJob, type Row } from '../data';
import { pick } from '../files';
import { Facts, Records } from '../owner/Display';
import { amount } from '../owner/model';
import {
  HospitalScope,
  downloadHospitalBinary,
  fileToBase64,
  hospitalWrite,
  useHospitalPaginated,
  useHospitalQuery,
  type HospitalScopeValue,
} from './shared';

export function HospitalPatients() {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  return (
    <Page title="Hospital patients" subtitle="Permanent patient profiles, duplicate checks, documents, and ID cards">
      <HospitalScope>
        {(scope) => (
          <PatientsContent
            scope={scope}
            search={search}
            setSearch={(v) => {
              setSearch(v);
              setPage(1);
            }}
            page={page}
            setPage={setPage}
          />
        )}
      </HospitalScope>
    </Page>
  );
}

function PatientsContent({
  scope,
  search,
  setSearch,
  page,
  setPage,
}: {
  scope: HospitalScopeValue;
  search: string;
  setSearch: (v: string) => void;
  page: number;
  setPage: (p: number) => void;
}) {
  const register=useWork().active?.permissions.includes('hospital.reception.operate');
  const [regOpen, setRegOpen] = useState(false);
  const [selectedId, setSelectedId] = useState('');
  const q = useDelay(search);
  const listQuery = useHospitalPaginated('/hospital/patients', {
    ...scope.params,
    q: q || undefined,
    page,
    limit: 20,
  });

  const rows: Row[] = listQuery.data?.data || [];
  const pagination = listQuery.data?.pagination;

  return (
    <>
      <Line style={{ alignItems: 'flex-end' }}>
        <Field
          label="Search patient (ID, name, mobile, visit #)"
          value={search}
          onChange={setSearch}
          style={grow}
        />
        {register&&<Act label="Register patient" icon={Plus} kind="solid" onPress={() => setRegOpen(true)} />}
      </Line>
      <Status query={listQuery}>
        <Records
          rows={rows}
          empty="No hospital patients match this search"
          columns={[
            'patient_code|Patient ID|1.15',
            'full_name|Name|1',
            ['Mobile', (r) => r.mobile_number || (r.mobile_unavailable ? 'Unavailable' : '—'), 1],
            'gender||0.75',
            'blood_group||0.85',
            'registration_date|Registered|0.95',
            'status||0.85',
          ]}
          actionsWeight={1.55}
          inline={(r) => (
            <Line style={{ gap: 6 }}>
              <Act compact label="Profile" kind="outline" onPress={() => setSelectedId(r.id)} />
              <Act
                compact
                label="ID Card"
                icon={Download}
                kind="quiet"
                onPress={() =>
                  void downloadHospitalBinary(
                    `/hospital/patients/${r.id}/id-card`,
                    `${r.patient_code}-id-card.pdf`,
                    'application/pdf',
                  ).catch((e) => notify(e?.message || 'Failed to download ID card', 'error'))
                }
              />
            </Line>
          )}
        />
        {pagination && (
          <Pager page={pagination.page} pages={pagination.totalPages} setPage={setPage} />
        )}
      </Status>
      {regOpen && (
        <RegisterPatientModal
          scope={scope}
          onClose={() => setRegOpen(false)}
          onCreated={(p) => {
            setRegOpen(false);
            setSelectedId(p.id);
          }}
        />
      )}
      {selectedId && (
        <PatientProfileModal
          patientId={selectedId}
          onClose={() => setSelectedId('')}
        />
      )}
    </>
  );
}

function RegisterPatientModal({
  scope,
  onClose,
  onCreated,
}: {
  scope: HospitalScopeValue;
  onClose: () => void;
  onCreated: (p: Row) => void;
}) {
  const job = useJob();
  const [fullName, setFullName] = useState('');
  const [mobile, setMobile] = useState('');
  const [mobileUnavailable, setMobileUnavailable] = useState(false);
  const [unavailableReason, setUnavailableReason] = useState('');
  const [altMobile, setAltMobile] = useState('');
  const [dob, setDob] = useState('');
  const [age, setAge] = useState('');
  const [gender, setGender] = useState('MALE');
  const [bloodGroup, setBloodGroup] = useState('');
  const [address, setAddress] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [guardianName, setGuardianName] = useState('');
  const [guardianRel, setGuardianRel] = useState('');

  const submit = () =>
    job.run(async () => {
      const created = await hospitalWrite('/hospital/patients', 'post', {
        hospital_id: scope.hospitalId,
        branch_id: scope.branchId,
        full_name: fullName,
        mobile_number: mobileUnavailable ? null : mobile || null,
        mobile_unavailable: mobileUnavailable,
        mobile_unavailable_reason: mobileUnavailable ? unavailableReason : null,
        alternate_mobile_number: altMobile || null,
        date_of_birth: dob || null,
        estimated_age_years: age ? Number(age) : null,
        gender: gender || null,
        blood_group: bloodGroup || null,
        address: address || null,
        emergency_contact_name: emergencyName || null,
        emergency_contact_number: emergencyPhone || null,
        guardian_name: guardianName || null,
        guardian_relationship: guardianRel || null,
      });
      if ((created.potential_duplicates || []).length > 0) {
        notify(
          `Registered ${created.patient_code} (note: ${created.potential_duplicates.length} potential matching profile(s) exist).`,
          'info',
        );
      } else {
        notify(`Patient ${created.patient_code} registered.`);
      }
      onCreated(created);
    });

  return (
    <Dialog
      open
      title="Register hospital patient"
      maxWidth={700}
      close={onClose}
      footer={
        <>
          <Act label="Save patient" kind="solid" busy={job.pending} onPress={submit} />
          {!!job.error && (
            <View style={{ width: '100%' }}>
              <Problem error={job.error} />
            </View>
          )}
        </>
      }
    >
      <Field label="Full name *" value={fullName} onChange={setFullName} />
      <Line style={{ alignItems: 'flex-end' }}>
        <Field
          label={mobileUnavailable ? 'Mobile (unavailable)' : 'Mobile number *'}
          value={mobile}
          onChange={setMobile}
          style={grow}
        />
        <Act
          kind={mobileUnavailable ? 'solid' : 'outline'}
          label={mobileUnavailable ? 'Mobile unavailable ✓' : 'No mobile?'}
          onPress={() => setMobileUnavailable(!mobileUnavailable)}
        />
      </Line>
      {mobileUnavailable && (
        <Field label="Reason mobile unavailable *" value={unavailableReason} onChange={setUnavailableReason} />
      )}
      <Line>
        <Field label="Alternate mobile" value={altMobile} onChange={setAltMobile} style={grow} />
        <Field label="Date of birth (YYYY-MM-DD)" value={dob} onChange={setDob} style={grow} />
        <Field label="Age (years)" value={age} onChange={setAge} style={{ minWidth: 100 }} />
      </Line>
      <Tabs items={['MALE', 'FEMALE', 'OTHER']} value={gender} onChange={setGender} />
      <Line>
        <Field label="Blood group (e.g. O+)" value={bloodGroup} onChange={setBloodGroup} style={grow} />
        <Field label="Address" value={address} onChange={setAddress} style={grow} />
      </Line>
      <Line>
        <Field label="Emergency contact name" value={emergencyName} onChange={setEmergencyName} style={grow} />
        <Field label="Emergency contact phone" value={emergencyPhone} onChange={setEmergencyPhone} style={grow} />
      </Line>
      <Line>
        <Field label="Guardian name (if minor)" value={guardianName} onChange={setGuardianName} style={grow} />
        <Field label="Guardian relationship" value={guardianRel} onChange={setGuardianRel} style={grow} />
      </Line>
    </Dialog>
  );
}

function PatientProfileModal({ patientId, onClose }: { patientId: string; onClose: () => void }) {
  const [tab, setTab] = useState('Profile');
  const [editing, setEditing] = useState(false);
  const job = useJob();
  const q = useHospitalQuery(`/hospital/patients/${patientId}`, undefined, Boolean(patientId));
  const p = q.data;
  const [name, setName] = useState('');
  const [address, setAddress] = useState('');
  const [phone, setPhone] = useState('');

  const startEdit = () => {
    setName(p?.full_name || '');
    setAddress(p?.address || '');
    setPhone(p?.mobile_number || '');
    setEditing(true);
  };

  const billing=useWork().active?.permissions.includes('hospital.billing');
  const [docType, setDocType]=useState('ID_PROOF');
  const uploadDoc = () =>
    job.run(async () => {
      const f = await pick(['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
      if (!f) return;
      const b64 = await fileToBase64(f);
      await hospitalWrite(`/hospital/patients/${patientId}/documents`, 'post', {
        document_type: docType,
        title: f.name || 'Patient document',
        file_name: f.name || 'document.pdf',
        mime_type: f.mimeType || 'application/pdf',
        content_base64: b64,
      });
    }, 'Patient document uploaded.');

  return (
    <Dialog open title={p ? `${p.full_name} (${p.patient_code})` : 'Patient profile'} close={onClose}>
      <Status query={q}>
        {p && (
          <>
            <Tabs
              items={['Profile', 'Visits', 'Appointments', 'Revisits', ...(billing?['Payments']:[]), 'Documents']}
              value={tab}
              onChange={setTab}
            />
            {tab === 'Profile' && (
              <>
                {editing ? (
                  <Panel>
                    <Problem error={job.error} />
                    <Field label="Full name" value={name} onChange={setName} />
                    <Field label="Mobile number" value={phone} onChange={setPhone} />
                    <Field label="Address" value={address} onChange={setAddress} />
                    <Line>
                      <Act label="Cancel" kind="outline" onPress={() => setEditing(false)} />
                      <Act
                        label="Save changes"
                        kind="solid"
                        busy={job.pending}
                        onPress={() =>
                          job.run(
                            async () => {
                              await hospitalWrite(`/hospital/patients/${p.id}`, 'put', {
                                full_name: name,
                                mobile_number: phone || null,
                                address: address || null,
                              });
                              setEditing(false);
                            },
                            'Administrative patient details updated.',
                          )
                        }
                      />
                    </Line>
                  </Panel>
                ) : (
                  <>
                    <Facts
                      row={p}
                      keys={[
                        'patient_code|Patient ID',
                        'full_name',
                        'mobile_number',
                        'alternate_mobile_number',
                        'date_of_birth',
                        'estimated_age_years',
                        'gender',
                        'blood_group',
                        'address',
                        'emergency_contact_name',
                        'emergency_contact_number',
                        'guardian_name',
                        'registration_date',
                        'status',
                      ]}
                    />
                    <Line>
                      <Act label="Edit details" kind="outline" onPress={startEdit} />
                      <Act
                        label="Download ID card"
                        icon={Download}
                        onPress={() =>
                          void downloadHospitalBinary(
                            `/hospital/patients/${p.id}/id-card`,
                            `${p.patient_code}-id-card.pdf`,
                            'application/pdf',
                          )
                        }
                      />
                    </Line>
                  </>
                )}
                {(p.previously_consulted_doctors || []).length > 0 && (
                  <Panel>
                    <T bold>Previously consulted doctors</T>
                    <Records
                      rows={p.previously_consulted_doctors}
                      columns={['doctor_name|Doctor', 'specialization', 'last_visit_date|Last visit']}
                    />
                  </Panel>
                )}
              </>
            )}
            {tab === 'Visits' && (
              <Records
                rows={p.visits || []}
                empty="No visits recorded"
                columns={['visit_number|Visit #', 'visit_date|Date', 'visit_type|Type', 'doctor_name|Doctor', 'token_number|Token', 'visit_status|Status']}
              />
            )}
            {tab === 'Appointments' && (
              <Records
                rows={p.appointments || []}
                empty="No appointments recorded"
                columns={['appointment_date|Date', 'slot_start_time|Time', 'doctor_name|Doctor', 'appointment_type|Type', 'status']}
              />
            )}
            {tab === 'Revisits' && (
              <Records
                rows={p.revisits || []}
                empty="No revisits recorded"
                columns={['recommended_date|Recommended', 'scheduled_date|Scheduled', 'doctor_name|Doctor', 'status']}
              />
            )}
            {tab === 'Payments' && (
              <Records
                rows={(p.payments || []).map((pay: Row) => ({ ...pay, amt: amount(pay.amount_paise) }))}
                empty="No consultation payments recorded"
                columns={['receipt_number|Receipt #', 'invoice_number|Invoice #', 'payment_date|Date', 'payment_method|Method', 'amt|Amount']}
              />
            )}
            {tab === 'Documents' && (
              <>
                <T bold>Document type</T>
                <Tabs items={['ID_PROOF','PHOTO','CONSENT_FORM','OTHER']} value={docType} onChange={setDocType}/>
                <Line>
                  <Act label="Upload document" icon={Upload} kind="solid" busy={job.pending} onPress={uploadDoc} />
                </Line>
                <Records
                  rows={p.documents || []}
                  empty="No administrative documents uploaded"
                  columns={['title', 'document_type|Type', 'file_name|File', 'created_at|Uploaded']}
                  inline={(doc) => (
                    <Act
                      compact
                      label="Download"
                      icon={Download}
                      kind="outline"
                      onPress={() =>
                        void downloadHospitalBinary(
                          `/hospital/patients/${p.id}/documents/${doc.id}/download`,
                          doc.file_name,
                          doc.mime_type,
                        )
                      }
                    />
                  )}
                />
              </>
            )}
          </>
        )}
      </Status>
    </Dialog>
  );
}
