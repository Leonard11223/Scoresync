import { db } from "../models/firebaseConfig.js";
import { collection, getDocs, query, limit } from "firebase/firestore";

export const homePage = async (req, res) => {
  try {
    // Get real stats from Firestore
    const [eventsSnap, usersSnap, scoresSnap] = await Promise.all([
      getDocs(query(collection(db, "events"), limit(500))),
      getDocs(query(collection(db, "users"), limit(500))),
      getDocs(query(collection(db, "events"))),
    ]);

    const totalEvents = eventsSnap.size || 0;
    const totalUsers  = usersSnap.size || 0;

    // Count live/ongoing events
    const liveEvents = eventsSnap.docs.filter(d => d.data().status === 'ongoing').length;

    res.render("home", {
      title: "Home",
      statEvents: totalEvents,
      statUsers:  totalUsers,
      statLive:   liveEvents,
    });
  } catch (err) {
    console.error("Home stats error:", err.message);
    res.render("home", {
      title: "Home",
      statEvents: 0,
      statUsers:  0,
      statLive:   0,
    });
  }
};
