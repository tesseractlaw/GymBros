/* =====================================================
   GYM BROS: settings
   Edit names, photos and colours here.
   ===================================================== */

const GAME_TITLE = 'Gym Bros';

// photo: path to a square image of the face, or null for a placeholder
const FIGHTERS = [
  { id: 'f1', name: 'Shubhanshu', photo: 'images/shubhanshu.jpg', color: '#e94b3c', glove: '#ffd166', special: 'headbutt', specialName: 'Rocket Headbutt' },
  { id: 'f2', name: 'Shivam',     photo: 'images/shivam.jpg',     color: '#3b7ddd', glove: '#f7f7f7', special: 'spin',     specialName: 'Protein Shake Tornado' },
  { id: 'f3', name: 'Gautam',     photo: 'images/gautam.jpg',     color: '#2fb67c', glove: '#ff8fab', special: 'pound',    specialName: 'Deadlift Slam' }
];

// Shared online scoreboard (Supabase). Leave url empty to keep scores
// on each device only.
// The publishable key is meant to be public: the database only lets
// visitors read the scoreboard and add new runs, never edit or delete.
const SCOREBOARD = {
  url: 'https://utnlqrrldiaevxmxjwzj.supabase.co',
  anonKey: 'sb_publishable_2YeyA5pOuawIBhWD7xXLow_bgdImyaQ',
  table: 'runs'
};
