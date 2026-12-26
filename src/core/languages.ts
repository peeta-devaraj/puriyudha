// The ten Indian languages the game can be shown in, besides English. They are the ones that
// both of Sarvam's translation models know. Prism is built for ten Indian languages too.
export type Language = {
  id: string; // for the page and the file name
  code: string; // what Sarvam calls it. Only Odia differs from the usual code
  name: string; // in its own letters
  english: string;
  script: string; // its letters, as Unicode names them
  months?: string; // the names of the months, where Chrome doesn't know them
};
export const LANGUAGES: readonly Language[] = [
  { id: "hi", code: "hi-IN", name: "हिन्दी", english: "Hindi", script: "Devanagari" },
  { id: "bn", code: "bn-IN", name: "বাংলা", english: "Bengali", script: "Bengali" },
  { id: "ta", code: "ta-IN", name: "தமிழ்", english: "Tamil", script: "Tamil" },
  { id: "te", code: "te-IN", name: "తెలుగు", english: "Telugu", script: "Telugu" },
  { id: "mr", code: "mr-IN", name: "मराठी", english: "Marathi", script: "Devanagari" },
  { id: "gu", code: "gu-IN", name: "ગુજરાતી", english: "Gujarati", script: "Gujarati" },
  { id: "kn", code: "kn-IN", name: "ಕನ್ನಡ", english: "Kannada", script: "Kannada" },
  { id: "ml", code: "ml-IN", name: "മലയാളം", english: "Malayalam", script: "Malayalam" },
  { id: "pa", code: "pa-IN", name: "ਪੰਜਾਬੀ", english: "Punjabi", script: "Gurmukhi", months: "ਜਨਵਰੀ ਫ਼ਰਵਰੀ ਮਾਰਚ ਅਪ੍ਰੈਲ ਮਈ ਜੂਨ ਜੁਲਾਈ ਅਗਸਤ ਸਤੰਬਰ ਅਕਤੂਬਰ ਨਵੰਬਰ ਦਸੰਬਰ" },
  { id: "or", code: "od-IN", name: "ଓଡ଼ିଆ", english: "Odia", script: "Oriya", months: "ଜାନୁଆରୀ ଫେବୃଆରୀ ମାର୍ଚ୍ଚ ଅପ୍ରେଲ ମଇ ଜୁନ ଜୁଲାଇ ଅଗଷ୍ଟ ସେପ୍ଟେମ୍ବର ଅକ୍ଟୋବର ନଭେମ୍ବର ଡିସେମ୍ବର" },
];
