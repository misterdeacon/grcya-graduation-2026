// 1) Paste your Firebase web config below (Firebase console → Project settings → Your apps → Web app).
window.GRCYA_CONFIG = {
  firebase: {
    apiKey: "AIzaSyBY3FxjFX_qIVfuUzLWAgDydaVh2ODR0Uo",
    authDomain: "grcya-graduation-2026.firebaseapp.com",
    databaseURL: "https://grcya-graduation-2026-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "grcya-graduation-2026",
    storageBucket: "grcya-graduation-2026.firebasestorage.app",
    messagingSenderId: "610145823569",
    appId: "1:610145823569:web:1a6994cda1bac5d86e8170"
  },
  // All data lives under this node, so this can share a Firebase project with other apps (e.g. the bingo).
  rootPath: "grcyaAwards",
  // Preset awards (LINE 2) and people below are saved to Firebase the first time a host logs in.
  // To push a new list later, edit it AND change presetId — the host panel will replace the award list once.
  defaultAwards: ["最佳忠心服侍奖", "最佳伸出援手奖", "最佳时尚服装奖", "最佳氛围担当奖", "最佳领袖风范奖",
                  "最佳暖心天使奖", "最佳隐藏实力奖", "最佳认亲认戚奖", "最佳聊天搭子奖", "最佳已读乱回奖"],
  // Preset participants (nicknames). Also saved on first host login; edit later in the host panel.
  defaultPeople: ["Jiemin", "Deacon", "Enci", "Jaclyn", "Boey", "Cein", "Faye", "Pei wen", "Elora", "Joe",
                  "Gab", "Chloe", "Yinyin", "Karen", "Cheesheng", "Grace chong", "Yiqian", "Engho", "Harry", "Jingqian",
                  "Kelphen", "Jeejay", "Pakyu", "Zhiyuan", "Eric", "Vanessa", "Nicky", "Anson", "Zoe", "Elvin",
                  "Grace", "Willard", "Jimmy", "Yuheng"],
  presetId: "line2-v2",
  defaultMinutes: 2,      // voting time per award
  revealSeconds: 5,       // countdown before a winner is shown
  // Optional: the link shown under the QR code. Leave empty to use index.html next to screen.html.
  joinUrl: ""
};
