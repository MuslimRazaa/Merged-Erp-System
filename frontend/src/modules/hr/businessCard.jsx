import { show } from '../../ui/show.jsx';
import { api } from '../core/auth.js';
import { EMP_Q, EMP_SAVED_PHOTO_URL } from './employeeForm.jsx';
import { evFetchBlob } from './employeeView.jsx';

/* ---- digital business card & email signature ------------------------
   The lab's Card Studio (public/card-studio.html, the PTIS Digital Card
   Studio with an embed mode added) runs in a frame:
     - on the employee form's "Card & Mail Signature" tab (embed=hr) HR sets
       the person's card up; every change comes back here as EMP_CARD and is
       saved with the employee's profile (businessCard);
     - on "My Card & Signature" (embed=self), open to everybody, the person
       sees their own card as HR set it up - read from /api/shared/me/card,
       which returns their own and nobody else's - and copies or downloads
       the card, the QR, the contact and the email signature.
   The frame and this page talk by postMessage, same origin only. */
export let EMP_CARD = null,
  MY_CARD = null,
  MY_PHOTO_URL = '';
export function cardFrameHtml(mode) {
  return (
    <iframe
      className="cardframe"
      data-mode={mode}
      src={`card-studio.html?embed=${mode}`}
      title="Card Studio"
      style={{ width: '100%', height: '1100px', border: '0', display: 'block', background: 'transparent' }}
    />
  );
}
/* The person as the employee form has them, for a card not yet set up. */
export function empCardFromForm() {
  const v = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };
  const phone = [v('ef-phonecode'), v('ef-phonenumber')].filter(Boolean).join(' ');
  return {
    name: [v('ef-first'), v('ef-last')].filter(Boolean).join(' '),
    role: v('ef-desig'),
    email: v('ef-email'),
    location: v('ef-loc'),
    phones: [{ type: 'Mobile', number: phone }],
    nameAr: '',
    roleAr: '',
    locationAr: '',
  };
}
/* What the office (ID) card prints besides the name and title: the
   Employee ID, NIC and phone as the form has them now, and the saved
   Photograph from Photo & Documents: a newly picked one before it is
   saved, else the saved one. HR only - the employee form is the only place
   it goes. */
export function empOfficeFromForm() {
  const v = (id) => {
    const el = document.getElementById(id);
    return el ? el.value.trim() : '';
  };
  return {
    empId: v('ef-empid'),
    cnic: v('ef-nic'),
    phone: [v('ef-phonecode'), v('ef-phonenumber')].filter(Boolean).join(' '),
    photo:
      (typeof EMP_Q !== 'undefined' && EMP_Q.photoUrl) ||
      (typeof EMP_SAVED_PHOTO_URL !== 'undefined' && EMP_SAVED_PHOTO_URL) ||
      '',
  };
}
/* Sends the office card on the Card tab the current ID, NIC, phone and
   Photograph, so a photo picked, removed or deleted shows there at once. */
export function empOfficePush() {
  document.querySelectorAll('iframe.cardframe[data-mode="hr"]').forEach((fr) => {
    if (fr.contentWindow)
      fr.contentWindow.postMessage({ type: 'ptis-card-office', office: empOfficeFromForm() }, location.origin);
  });
}
export function cardPayload(mode) {
  if (mode === 'hr') {
    const c = EMP_CARD || {};
    return {
      type: 'ptis-card',
      person: c.person || empCardFromForm(),
      company: c.company,
      prefs: c.prefs,
      office: empOfficeFromForm(),
    };
  }
  if (!MY_CARD) return null;
  const c = MY_CARD.card || {};
  return {
    type: 'ptis-card',
    company: c.company,
    prefs: c.prefs,
    office: { empId: MY_CARD.employeeId || '', cnic: MY_CARD.nic || '', phone: MY_CARD.phone || '', photo: MY_PHOTO_URL || '' },
    person: c.person || {
      name: MY_CARD.name,
      role: MY_CARD.designation,
      email: MY_CARD.email,
      location: MY_CARD.location,
      phones: [{ type: 'Mobile', number: MY_CARD.phone || '' }],
      nameAr: '',
      roleAr: '',
      locationAr: '',
    },
  };
}
export function cardSend(fr) {
  const p = cardPayload(fr.dataset.mode);
  if (p && fr.contentWindow) fr.contentWindow.postMessage(p, location.origin);
}
export function empCardReset() {
  EMP_CARD = null;
  document.querySelectorAll('iframe.cardframe[data-mode="hr"]').forEach(cardSend);
}
export async function renderMyCard() {
  const c = document.getElementById('content');
  show(
    c,
    <div className="card">
      <div className="card-h">
        {'My Card & Signature'}
        <span className="hint" style={{ fontWeight: '400' }}>
          {' — your digital business card and email signature: copy them, or download the card, QR code, contact and signature'}
        </span>
      </div>
      <div className="card-b">
        <div id="mycard-note" className="hint" style={{ marginBottom: '8px' }}>
          Loading your details…
        </div>
        {cardFrameHtml('self')}
      </div>
    </div>,
  );
  try {
    MY_CARD = await api('/api/shared/me/card');
    // the office ID card prints the person's own photo
    if (MY_CARD.hasPhoto) {
      try {
        const b = await evFetchBlob('/api/shared/me/photo');
        if (MY_PHOTO_URL) URL.revokeObjectURL(MY_PHOTO_URL);
        MY_PHOTO_URL = URL.createObjectURL(b);
      } catch (e) {
        console.warn('own photo not loaded:', e.message);
      }
    }
    const note = document.getElementById('mycard-note');
    if (note)
      show(
        note,
        MY_CARD.card
          ? 'Set up by HR. To change a detail on it, ask HR — it is kept with your employee record.'
          : 'Made from your employee record. HR can set it up further under Human Resources › Employees › Card & Mail Signature.',
      );
    document.querySelectorAll('iframe.cardframe[data-mode="self"]').forEach(cardSend);
  } catch (e) {
    const note = document.getElementById('mycard-note');
    if (note) note.textContent = 'Your card could not be loaded — ' + (e.message || e) + '.';
  }
}
export const EMP_SECTIONS = [
  { k: 'basic', l: 'Basic Info' },
  { k: 'personal', l: 'Personal Details' },
  { k: 'access', l: 'Account & Access' },
  { k: 'employment', l: 'Shift & Employment' },
  { k: 'comp', l: 'Compensation' },
  { k: 'address', l: 'Address' },
  { k: 'bank', l: 'Bank & Personal' },
  { k: 'ref', l: 'Reference' },
  { k: 'kin', l: 'Next of Kin' },
  { k: 'card', l: 'Card & Mail Signature' },
  { k: 'docs', l: 'Photo & Documents' },
];
export let EMP_LIST = [],
  EMP_EDIT = null,
  EMP_TAB = 'basic';

/* Other files change these through here: an import is read-only. */
export function set_EMP_LIST(v) {
  return (EMP_LIST = v);
}
export function set_EMP_CARD(v) {
  return (EMP_CARD = v);
}
export function set_EMP_TAB(v) {
  return (EMP_TAB = v);
}
export function set_EMP_EDIT(v) {
  return (EMP_EDIT = v);
}

/* Runs once the page is on screen (see src/legacy.js). */
export function setup() {
  window.addEventListener('message', (e) => {
    if (e.origin !== location.origin) return;
    const d = e.data || {};
    if (!/^ptis-card-/.test(d.type || '')) return;
    const fr = [...document.querySelectorAll('iframe.cardframe')].find((f) => f.contentWindow === e.source);
    if (!fr) return;
    if (d.type === 'ptis-card-height') fr.style.height = Math.max(700, (+d.h || 0) + 12) + 'px';
    else if (d.type === 'ptis-card-ready') cardSend(fr);
    else if (d.type === 'ptis-card-change' && fr.dataset.mode === 'hr')
      EMP_CARD = { person: d.person, company: d.company, prefs: d.prefs };
  });
}
