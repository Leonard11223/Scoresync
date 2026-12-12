import { db } from "../models/firebaseConfig.js";
import {
  collection, addDoc, getDocs, getDoc, doc,
  updateDoc, deleteDoc, serverTimestamp,
} from "firebase/firestore";
import { autoCreateRegistrationRecord, autoDeleteRegistrationRecord } from "./inventoryController.js";
import { sanitizeText } from "../utils/sanitize.js";

// ─── Eliminate contestant (manual) ───────────────────────────────────────────
export const eliminateContestant = async (req, res) => {
  const { eventId, id } = req.params;
  try {
    const cSnap = await getDoc(doc(db, "events", eventId, "contestants", id));
    if (!cSnap.exists()) {
      req.flash("error_msg", "Contestant not found.");
      return res.redirect(`/events/${eventId}`);
    }
    await updateDoc(doc(db, "events", eventId, "contestants", id), {
      eliminated: true,
      eliminatedAt: serverTimestamp(),
      eliminatedBy: "manual",
      eliminatedRound: "eliminations",
    });
    req.flash("success_msg", `"${cSnap.data().name}" has been eliminated.`);
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    console.error(err);
    req.flash("error_msg", "Failed to eliminate contestant.");
    res.redirect(`/events/${eventId}`);
  }
};

// ─── Restore eliminated contestant ───────────────────────────────────────────
export const restoreContestant = async (req, res) => {
  const { eventId, id } = req.params;
  try {
    const cSnap = await getDoc(doc(db, "events", eventId, "contestants", id));
    if (!cSnap.exists()) {
      req.flash("error_msg", "Contestant not found.");
      return res.redirect(`/events/${eventId}`);
    }
    await updateDoc(doc(db, "events", eventId, "contestants", id), {
      eliminated: false,
      eliminatedAt: null,
      eliminatedBy: null,
      eliminatedRound: null,
    });
    req.flash("success_msg", `"${cSnap.data().name}" has been restored.`);
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    console.error(err);
    req.flash("error_msg", "Failed to restore contestant.");
    res.redirect(`/events/${eventId}`);
  }
};

// ─── Auto-eliminate: keep top N by score, eliminate the rest ─────────────────
export const autoEliminate = async (req, res) => {
  const { eventId } = req.params;
  const topN = parseInt(req.body.topN, 10);
  if (!topN || topN < 1) {
    req.flash("error_msg", "Invalid Top N value.");
    return res.redirect(`/events/${eventId}`);
  }
  try {
    const [cSnap, sSnap] = await Promise.all([
      getDocs(collection(db, "events", eventId, "contestants")),
      getDocs(collection(db, "events", eventId, "scores")),
    ]);

    const contestants = cSnap.docs.map(d => ({ id: d.id, ...d.data() }));
    const allScores = sSnap.docs.map(d => d.data());

    // Compute total score per contestant (sum of all score values averaged per criterion)
    const scored = contestants.map(c => {
      const myScores = allScores.filter(s => s.contestantId === c.id);
      const total = myScores.reduce((sum, s) => sum + (Number(s.score) || 0), 0);
      return { ...c, _total: total };
    });

    // Sort descending by total score
    scored.sort((a, b) => b._total - a._total);

    // Update event with eliminationTopN
    await updateDoc(doc(db, "events", eventId), {
      eliminationTopN: topN,
      currentRound: "eliminations",
    });

    // Eliminate all except top N
    const writes = scored.map((c, i) => {
      const shouldEliminate = i >= topN;
      return updateDoc(doc(db, "events", eventId, "contestants", c.id), {
        eliminated: shouldEliminate,
        eliminatedAt: shouldEliminate ? serverTimestamp() : null,
        eliminatedBy: shouldEliminate ? "auto" : null,
        eliminatedRound: shouldEliminate ? "eliminations" : null,
      });
    });
    await Promise.all(writes);

    const eliminatedCount = Math.max(0, scored.length - topN);
    req.flash("success_msg", `Auto-elimination complete. Top ${topN} advance; ${eliminatedCount} eliminated.`);
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    console.error(err);
    req.flash("error_msg", "Auto-elimination failed.");
    res.redirect(`/events/${eventId}`);
  }
};

// Contestants are sub-collections under events: events/{eventId}/contestants

// ─── Add contestant form ──────────────────────────────────────────────────────
export const addContestantPage = async (req, res) => {
  try {
    const eSnap = await getDoc(doc(db, "events", req.params.eventId));
    if (!eSnap.exists()) return res.redirect("/events");

    const ev = eSnap.data();

    // Limit check removed — no contestant limit enforced

    const PAYMENT_TYPES = ['talent','cultural','choral','dance','culinary','booth','sports','academic','other'];
    res.render("contestants/create", {
      title: "Add Contestant",
      event: { id: eSnap.id, ...ev },
      userName: req.session.userName,
      userRole: req.session.userRole,
      userInitial: (req.session.userName || "U")[0].toUpperCase(),
      isAdmin: req.session.userRole === "admin",
      isOrganizer: req.session.userRole === "organizer",
      isTabulator: req.session.userRole === "tabulator",
      isPaymentType: PAYMENT_TYPES.includes(ev.type),
    });
  } catch (err) {
    req.flash("error_msg", "Could not load event.");
    res.redirect("/events");
  }
};

// ─── Store contestant ─────────────────────────────────────────────────────────
export const storeContestant = async (req, res) => {
  const name            = sanitizeText(req.body.name, 100);
  const number          = sanitizeText(req.body.number, 10);
  const barangay        = sanitizeText(req.body.barangay, 100);
  const age             = sanitizeText(req.body.age, 5);
  const gender          = sanitizeText(req.body.gender, 20);
  const description     = sanitizeText(req.body.description, 500);
  const photo           = req.body.photo  || "";
  const platform        = sanitizeText(req.body.platform, 500);
  const submissionLink  = sanitizeText(req.body.submissionLink, 500);
  const registrationFee = req.body.registrationFee || "";
  const { eventId } = req.params;
  try {
    // Parallel fetch — event + contestants at the same time
    const [eSnap, cSnapInit] = await Promise.all([
      getDoc(doc(db, "events", eventId)),
      getDocs(collection(db, "events", eventId, "contestants")),
    ]);
    if (eSnap.exists()) {
      // Limit check removed
    }

    const docRef = await addDoc(collection(db, "events", eventId, "contestants"), {
      name,
      number:          number          || "",
      barangay:        barangay        || "",
      age:             age             || "",
      gender:          gender          || "",
      description:     description     || "",
      platform:        platform        || "",
      submissionLink:  submissionLink  || "",
      photo:           photo           || "",
      registrationFee: Number(registrationFee) || 0,
      createdAt:       serverTimestamp(),
    });

    // Auto-create a ticket/income record for the registration fee
    await autoCreateRegistrationRecord(eventId, name, docRef.id, registrationFee, req.session.userId);

    req.flash("success_msg", `Contestant "${name}" added.`);
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    console.error(err);
    req.flash("error_msg", "Failed to add contestant.");
    res.redirect(`/events/${eventId}/contestants/add`);
  }
};

// ─── Edit contestant form ─────────────────────────────────────────────────────
export const editContestantPage = async (req, res) => {
  const { eventId, id } = req.params;
  try {
    const [eSnap, cSnap] = await Promise.all([
      getDoc(doc(db, "events", eventId)),
      getDoc(doc(db, "events", eventId, "contestants", id)),
    ]);
    if (!eSnap.exists() || !cSnap.exists()) return res.redirect(`/events/${eventId}`);
    const PAYMENT_TYPES = ['talent','cultural','choral','dance','culinary','booth','sports','academic','other'];
    res.render("contestants/edit", {
      title: "Edit Contestant",
      event:      { id: eSnap.id, ...eSnap.data() },
      contestant: { id: cSnap.id, ...cSnap.data() },
      userName: req.session.userName,
      userRole: req.session.userRole,
      userInitial: (req.session.userName || "U")[0].toUpperCase(),
      isAdmin: req.session.userRole === "admin",
      isOrganizer: req.session.userRole === "organizer",
      isTabulator: req.session.userRole === "tabulator",
      isPaymentType: PAYMENT_TYPES.includes(eSnap.data().type),
    });
  } catch (err) {
    req.flash("error_msg", "Could not load contestant.");
    res.redirect(`/events/${eventId}`);
  }
};

// ─── Update contestant ────────────────────────────────────────────────────────
export const updateContestant = async (req, res) => {
  const { eventId, id } = req.params;
  const name        = sanitizeText(req.body.name, 100);
  const number      = sanitizeText(req.body.number, 10);
  const barangay    = sanitizeText(req.body.barangay, 100);
  const age         = sanitizeText(req.body.age, 5);
  const gender      = sanitizeText(req.body.gender, 20);
  const description = sanitizeText(req.body.description, 500);
  const photo       = req.body.photo  || "";
  const platform    = sanitizeText(req.body.platform, 500);
  const submissionLink = sanitizeText(req.body.submissionLink, 500);
  try {
    await updateDoc(doc(db, "events", eventId, "contestants", id), {
      name,
      number:          number          || "",
      barangay:        barangay        || "",
      age:             age             || "",
      gender:          gender          || "",
      description:     description     || "",
      platform:        platform        || "",
      submissionLink:  submissionLink  || "",
      photo:           photo           || "",
    });
    req.flash("success_msg", "Contestant updated.");
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    req.flash("error_msg", "Failed to update contestant.");
    res.redirect(`/events/${eventId}`);
  }
};

// ─── Delete contestant ────────────────────────────────────────────────────────
export const deleteContestant = async (req, res) => {
  const { eventId, id } = req.params;
  try {
    await deleteDoc(doc(db, "events", eventId, "contestants", id));
    // Auto-delete the linked registration fee ticket record
    await autoDeleteRegistrationRecord(eventId, id);
    req.flash("success_msg", "Contestant removed.");
  } catch (err) {
    req.flash("error_msg", "Failed to remove contestant.");
  }
  res.redirect(`/events/${eventId}`);
};

// ─── Public self-registration page ───────────────────────────────────────────
export const selfRegisterPage = async (req, res) => {
  const { eventId } = req.params;
  try {
    const eSnap = await getDoc(doc(db, "events", eventId));
    if (!eSnap.exists()) return res.status(404).send("Event not found.");
    const ev = eSnap.data();
    if (ev.status === 'completed' || ev.status === 'cancelled') {
      return res.send(`<div style="font-family:sans-serif;text-align:center;padding:80px;background:#060e1a;color:#e2e8f0;min-height:100vh"><h2>Registration Closed</h2><p>This event is no longer accepting contestants.</p></div>`);
    }
    const flash = req.session._flash || {};
    req.session._flash = {};
    res.render("contestants/register", {
      title:     `Register — ${ev.name}`,
      event:     { id: eSnap.id, ...ev },
      success_msg: (flash.success_msg || [])[0] || "",
      error_msg:   (flash.error_msg   || [])[0] || "",
    });
  } catch (err) {
    res.status(500).send("Could not load registration form.");
  }
};

export const selfRegister = async (req, res) => {
  const { eventId } = req.params;
  const { name, barangay, age, platform, contact } = req.body;
  const submissionLink = (req.body.submissionLink || "").trim().substring(0, 500);
  try {
    if (!name || !name.trim()) {
      if (!req.session._flash) req.session._flash = {};
      req.session._flash.error_msg = ["Full name is required."];
      return res.redirect(`/events/${eventId}/self-register`);
    }

    // Check max contestants
    const eSnap = await getDoc(doc(db, "events", eventId));
    if (eSnap.exists()) {
      const maxContestants = Number(eSnap.data().maxContestants) || 0;
      if (maxContestants > 0) {
        const cSnap = await getDocs(collection(db, "events", eventId, "contestants"));
        if (cSnap.size >= maxContestants) {
          if (!req.session._flash) req.session._flash = {};
          req.session._flash.error_msg = [`Registration is full. This event only allows ${maxContestants} contestants.`];
          return res.redirect(`/events/${eventId}/self-register`);
        }
      }
    }

    await addDoc(collection(db, "events", eventId, "contestants"), {
      name:        name.trim(),
      barangay:    barangay  || "",
      age:         age       || "",
      platform:    platform  || "",
      contact:     contact   || "",
      submissionLink: submissionLink || "",
      photo:       "",
      number:      "",
      status:      "pending_approval", // needs admin approval
      selfRegistered: true,
      createdAt:   serverTimestamp(),
    });

    if (!req.session._flash) req.session._flash = {};
    req.session._flash.success_msg = [`Thank you, ${name.trim()}! Your registration has been submitted and is pending approval.`];
    res.redirect(`/events/${eventId}/self-register`);
  } catch (err) {
    console.error(err);
    if (!req.session._flash) req.session._flash = {};
    req.session._flash.error_msg = ["Failed to submit registration. Please try again."];
    res.redirect(`/events/${eventId}/self-register`);
  }
};

// ─── Bulk import contestants via CSV ──────────────────────────────────────────
export const importContestantsCSV = async (req, res) => {
  const { eventId } = req.params;
  const { csvData } = req.body; // raw CSV text sent from frontend

  if (!csvData) {
    req.flash('error_msg', 'No CSV data received.');
    return res.redirect(`/events/${eventId}`);
  }

  try {
    const lines = csvData.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    if (lines.length < 2) {
      req.flash('error_msg', 'CSV must have a header row and at least one data row.');
      return res.redirect(`/events/${eventId}`);
    }

    // Parse header row
    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
    const nameIdx     = headers.findIndex(h => h.includes('name'));
    const numberIdx   = headers.findIndex(h => h.includes('number') || h.includes('no'));
    const barangayIdx = headers.findIndex(h => h.includes('barangay') || h.includes('brgy'));
    const ageIdx      = headers.findIndex(h => h.includes('age'));
    const teamIdx     = headers.findIndex(h => h.includes('team') || h.includes('school') || h.includes('org'));

    if (nameIdx === -1) {
      req.flash('error_msg', 'CSV must have a "name" column.');
      return res.redirect(`/events/${eventId}`);
    }

    let imported = 0;
    let skipped = 0;

    for (let i = 1; i < lines.length; i++) {
      const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
      const name = sanitizeText(cols[nameIdx] || '', 100);
      if (!name) { skipped++; continue; }

      const data = {
        name,
        number:   numberIdx !== -1 ? sanitizeText(cols[numberIdx] || '', 20) : String(i),
        barangay: barangayIdx !== -1 ? sanitizeText(cols[barangayIdx] || '', 100) : '',
        age:      ageIdx !== -1 ? sanitizeText(cols[ageIdx] || '', 10) : '',
        team:     teamIdx !== -1 ? sanitizeText(cols[teamIdx] || '', 100) : '',
        photo:    '',
        eliminated: false,
        createdAt: serverTimestamp(),
      };

      await addDoc(collection(db, 'events', eventId, 'contestants'), data);
      imported++;
    }

    req.flash('success_msg', `✅ Imported ${imported} contestant(s) successfully.${skipped > 0 ? ` (${skipped} skipped)` : ''}`);
    res.redirect(`/events/${eventId}`);
  } catch (err) {
    console.error('[CSV import]', err);
    req.flash('error_msg', 'Failed to import contestants: ' + err.message);
    res.redirect(`/events/${eventId}`);
  }
};
