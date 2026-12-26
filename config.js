// 1) Paste your Firebase web config below (Firebase console → Project settings → Your apps → Web app).
// 2) While apiKey still says PASTE, the site runs in DEMO mode: data lives in this browser only,
//    so you can try everything by opening the three pages in different tabs.
window.GRCYA_CONFIG = {
  firebase: {
    apiKey: "PASTE_API_KEY",
    authDomain: "your-project.firebaseapp.com",
    databaseURL: "https://your-project-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "your-project",
    appId: "PASTE_APP_ID"
  },
  // All data lives under this node, so this can share a Firebase project with other apps (e.g. the bingo).
  rootPath: "grcyaAwards",
  // Award list used the first time the host panel opens (edit later in the host panel).
  defaultAwards: ["最佳忠心服侍奖", "最佳伸出援手奖", "最佳时尚服装奖", "最佳氛围担当奖", "最佳领袖风范奖",
                  "最佳暖心天使奖", "最佳隐藏实力奖", "最佳认亲认戚奖", "最佳聊天搭子奖", "最佳已读乱回奖"],
  defaultMinutes: 2,      // voting time per award
  revealSeconds: 10,      // countdown before a winner is shown
  // Optional: the link shown under the QR code. Leave empty to use index.html next to screen.html.
  joinUrl: ""
};
