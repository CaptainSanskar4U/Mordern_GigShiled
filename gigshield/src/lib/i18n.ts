import type { Language } from './validators';

export type TranslationKey =
  | 'nav.home'
  | 'nav.moreTools'
  | 'nav.newReport'
  | 'nav.myCases'
  | 'nav.protectionTools'
  | 'nav.docScanner'
  | 'nav.policyRadar'
  | 'nav.payoutAuditor'
  | 'nav.reportGenerator'
  | 'nav.riderCam'
  | 'nav.verifyDossier'
  | 'nav.sos'
  | 'nav.signOut'
  | 'nav.tools'
  | 'nav.installApp'
  | 'home.title'
  | 'home.subtitle'
  | 'home.actionReportTitle'
  | 'home.actionReportDesc'
  | 'home.actionPayoutTitle'
  | 'home.actionPayoutDesc'
  | 'home.actionCasesTitle'
  | 'home.actionCasesDesc'
  | 'home.moreTitle'
  | 'home.openCasesCount'
  | 'home.noOpenCases'
  | 'home.noticeHeading'
  | 'auth.stepLabel'
  | 'auth.heading'
  | 'auth.subheading'
  | 'auth.signInTab'
  | 'auth.createAccountTab'
  | 'auth.emailLabel'
  | 'auth.passwordLabel'
  | 'auth.nameLabel'
  | 'auth.signInBtn'
  | 'auth.createBtn'
  | 'auth.judgeDemoBtn'
  | 'auth.judgeDemoHint'
  | 'auth.noOtpNote'
  | 'auth.verifyLink'
  | 'auth.heroTag'
  | 'auth.heroTitle1'
  | 'auth.heroTitle2'
  | 'auth.heroBody'
  | 'sandbox.banner'
  | 'sandbox.reset'
  | 'status.draft'
  | 'status.filed'
  | 'status.escalated'
  | 'status.resolved'
  | 'cases.title'
  | 'cases.subtitle'
  | 'cases.newReport'
  | 'cases.allStatuses'
  | 'cases.policyRiskBadge'
  | 'cases.exportDossier'
  | 'sos.title'
  | 'sos.subtitle'
  | 'sos.call112'
  | 'sos.offlineReady'
  | 'sos.offlineActive'
  | 'sos.findLocation'
  | 'sos.nearbyHelp'
  | 'sos.saveNote'
  | 'sos.directoryTitle'
  | 'payout.title'
  | 'payout.subtitle'
  | 'payout.draftDispute'
  | 'payout.saveToCase'
  | 'verify.title'
  | 'verify.subtitle'
  | 'verify.intact'
  | 'verify.mismatch'
  | 'verify.notFound'
  | 'nav.collectiveRadar'
  | 'collective.title'
  | 'collective.subtitle'
  | 'voice.title'
  | 'voice.subtitle'
  | 'trust.chainIntact'
  | 'trust.chainBroken'
  | 'policy.watcherTitle';

const EN: Record<TranslationKey, string> = {
  'nav.home': 'Home',
  'nav.moreTools': 'More Tools',
  'nav.newReport': 'Report an Issue',
  'nav.myCases': 'My Cases',
  'nav.protectionTools': 'More Tools',
  'nav.docScanner': 'Document Q&A',
  'nav.policyRadar': 'Policy Alerts',
  'nav.payoutAuditor': 'Check Payout',
  'nav.reportGenerator': 'Write a Letter',
  'nav.riderCam': 'Evidence Camera',
  'nav.verifyDossier': 'Check a File',
  'nav.sos': 'Emergency SOS',
  'nav.signOut': 'Sign out',
  'nav.tools': 'Tools',
  'nav.installApp': 'Install GigShield',
  'home.title': 'How can we help today?',
  'home.subtitle': 'Choose a task below. Everything you save stays private in your account.',
  'home.actionReportTitle': 'Report an issue',
  'home.actionReportDesc': 'Speak or type what happened and attach photos, screenshots, or receipts.',
  'home.actionPayoutTitle': 'Check my payout',
  'home.actionPayoutDesc': 'Upload a payout slip or paste trips to find any missing rupees.',
  'home.actionCasesTitle': 'My open cases',
  'home.actionCasesDesc': 'Review updates, deadlines, and complaint PDFs ready to share.',
  'home.moreTitle': 'More protection tools',
  'home.openCasesCount': 'open case',
  'home.noOpenCases': 'No open cases right now',
  'home.noticeHeading': 'Worth a quick look',
  'auth.stepLabel': 'Step 1 · Safe Sign-In',
  'auth.heading': 'Open your workspace',
  'auth.subheading': 'Sign in with your email, or open a sample workspace with one click.',
  'auth.signInTab': 'Sign In',
  'auth.createAccountTab': 'Create Account',
  'auth.emailLabel': 'Email address',
  'auth.passwordLabel': 'Password',
  'auth.nameLabel': 'Your name',
  'auth.signInBtn': 'Sign In',
  'auth.createBtn': 'Create Account',
  'auth.judgeDemoBtn': 'Try Judge Demo Sandbox',
  'auth.judgeDemoHint': 'Opens a sample Swiggy underpayment case with evidence, payout check, and a verifiable PDF.',
  'auth.noOtpNote': 'No OTP needed. Passwords are stored securely.',
  'auth.verifyLink': 'Check a complaint file',
  'auth.heroTag': 'Worker Support & Proof',
  'auth.heroTitle1': 'Document clearly.',
  'auth.heroTitle2': 'Prove every rupee.',
  'auth.heroBody':
    'Record workplace issues by voice or text, spot missing pay in rupees, keep evidence private, and share complaint PDFs anyone can check.',
  'sandbox.banner': 'Judge Demo Sandbox — sample workspace. Reset anytime.',
  'sandbox.reset': 'Reset Demo Data',
  'status.draft': 'Draft',
  'status.filed': 'Filed',
  'status.escalated': 'Escalated',
  'status.resolved': 'Resolved',
  'cases.title': 'My Cases',
  'cases.subtitle': 'Track status, deadlines, policy alerts, evidence, and printable complaint files.',
  'cases.newReport': 'Report an Issue',
  'cases.allStatuses': 'All statuses',
  'cases.policyRiskBadge': 'Policy alert matches this platform',
  'cases.exportDossier': 'Export Dossier PDF',
  'sos.title': 'Emergency SOS',
  'sos.subtitle': 'No animation. No AI delay. Calling opens your phone dialer directly.',
  'sos.call112': 'Call 112 (Emergency)',
  'sos.offlineReady': 'Cached for offline use',
  'sos.offlineActive': 'Offline mode active',
  'sos.findLocation': 'Find my location',
  'sos.nearbyHelp': 'Find nearby help',
  'sos.saveNote': 'Save note on this phone',
  'sos.directoryTitle': 'Verified Emergency & Support Directory (India)',
  'payout.title': 'Check My Payout',
  'payout.subtitle': 'Upload a slip, PDF, screenshot, or paste trips to see exact missing pay in ₹.',
  'payout.draftDispute': 'Write Dispute Letter',
  'payout.saveToCase': 'Save Check to Case',
  'verify.title': 'Check a File',
  'verify.subtitle': 'Make sure a GigShield complaint file or piece of evidence has not been changed. No login needed.',
  'verify.intact': 'This document is genuine and untouched',
  'verify.mismatch': 'This file was changed',
  'verify.notFound': 'No matching record found',
  'nav.collectiveRadar': 'Worker Patterns',
  'collective.title': 'Worker Patterns',
  'collective.subtitle': 'See if other riders on the same app are facing similar problems. No personal details are ever shown.',
  'voice.title': 'Speak what happened',
  'voice.subtitle': 'Hindi, Marathi, or English — we type it out and fill the form for you.',
  'trust.chainIntact': 'History verified intact',
  'trust.chainBroken': 'History check failed',
  'policy.watcherTitle': 'Auto-Check Settings',
};

const HI: Record<TranslationKey, string> = {
  'nav.home': 'होम',
  'nav.moreTools': 'अन्य टूल्स',
  'nav.newReport': 'शिकायत दर्ज करें',
  'nav.myCases': 'मेरे केस',
  'nav.protectionTools': 'अन्य टूल्स',
  'nav.docScanner': 'दस्तावेज़ प्रश्नोत्तर',
  'nav.policyRadar': 'पॉलिसी अलर्ट',
  'nav.payoutAuditor': 'पेआउट जाँचें',
  'nav.reportGenerator': 'पत्र लिखें',
  'nav.riderCam': 'सबूत कैमरा',
  'nav.verifyDossier': 'फ़ाइल जाँचें',
  'nav.sos': 'आपातकालीन SOS',
  'nav.signOut': 'साइन आउट',
  'nav.tools': 'टूल्स',
  'nav.installApp': 'GigShield इंस्टॉल करें',
  'home.title': 'आज हम कैसे मदद करें?',
  'home.subtitle': 'नीचे से कोई काम चुनें। आपकी सभी जानकारी निजी रहती है।',
  'home.actionReportTitle': 'समस्या दर्ज करें',
  'home.actionReportDesc': 'बोलकर या लिखकर बताएँ और फ़ोटो, स्क्रीनशॉट या रसीद जोड़ें।',
  'home.actionPayoutTitle': 'मेरा पेआउट जाँचें',
  'home.actionPayoutDesc': 'पेआउट स्लिप डालकर देखें कि कितने रुपये कम मिले हैं।',
  'home.actionCasesTitle': 'मेरे खुले केस',
  'home.actionCasesDesc': 'अपडेट, अंतिम तिथि और शिकायत PDF देखें।',
  'home.moreTitle': 'अन्य सुरक्षा टूल्स',
  'home.openCasesCount': 'खुला केस',
  'home.noOpenCases': 'अभी कोई खुला केस नहीं है',
  'home.noticeHeading': 'एक नज़र देख लें',
  'auth.stepLabel': 'चरण 1 · सुरक्षित लॉगिन',
  'auth.heading': 'अपना कार्यक्षेत्र खोलें',
  'auth.subheading': 'ईमेल से लॉगिन करें, या एक क्लिक में सैंपल कार्यक्षेत्र खोलें।',
  'auth.signInTab': 'लॉगिन',
  'auth.createAccountTab': 'नया खाता',
  'auth.emailLabel': 'ईमेल पता',
  'auth.passwordLabel': 'पासवर्ड',
  'auth.nameLabel': 'आपका नाम',
  'auth.signInBtn': 'लॉगिन करें',
  'auth.createBtn': 'खाता बनाएँ',
  'auth.judgeDemoBtn': 'जज डेमो सैंडबॉक्स चलाएँ',
  'auth.judgeDemoHint': 'सबूत, पेआउट जाँच और जाँचने योग्य PDF सहित तैयार Swiggy केस तुरंत खोलें।',
  'auth.noOtpNote': 'OTP की ज़रूरत नहीं। आपका पासवर्ड सुरक्षित रखा जाता है।',
  'auth.verifyLink': 'शिकायत फ़ाइल जाँचें',
  'auth.heroTag': 'कामगार सहायता और प्रमाण',
  'auth.heroTitle1': 'साफ़ दर्ज करें।',
  'auth.heroTitle2': 'हर रुपये का सबूत दें।',
  'auth.heroBody':
    'बोलकर या लिखकर शिकायत दर्ज करें, कम मिले रुपये पकड़ें, सबूत निजी रखें और जाँचने योग्य PDF बनाएँ।',
  'sandbox.banner': 'जज डेमो सैंडबॉक्स — सैंपल कार्यक्षेत्र। कभी भी रीसेट करें।',
  'sandbox.reset': 'डेमो रीसेट करें',
  'status.draft': 'ड्राफ्ट',
  'status.filed': 'दर्ज',
  'status.escalated': 'एस्केलेटेड',
  'status.resolved': 'सुलझा हुआ',
  'cases.title': 'मेरे केस',
  'cases.subtitle': 'स्थिति, समय-सीमा, पॉलिसी अलर्ट, सबूत और शिकायत फ़ाइल देखें।',
  'cases.newReport': 'शिकायत दर्ज करें',
  'cases.allStatuses': 'सभी स्थितियाँ',
  'cases.policyRiskBadge': 'इस प्लेटफ़ॉर्म पर पॉलिसी अलर्ट है',
  'cases.exportDossier': 'डोज़ियर PDF निर्यात करें',
  'sos.title': 'आपातकालीन SOS',
  'sos.subtitle': 'कोई देरी नहीं। सीधे आपके फ़ोन का डायलर खुलता है।',
  'sos.call112': '112 पर कॉल करें (आपातकाल)',
  'sos.offlineReady': 'ऑफ़लाइन उपयोग हेतु सुरक्षित',
  'sos.offlineActive': 'ऑफ़लाइन मोड सक्रिय',
  'sos.findLocation': 'मेरी लोकेशन खोजें',
  'sos.nearbyHelp': 'नज़दीकी मदद खोजें',
  'sos.saveNote': 'फ़ोन पर नोट सेव करें',
  'sos.directoryTitle': 'सत्यापित आपातकालीन और सहायता नंबर (भारत)',
  'payout.title': 'मेरा पेआउट जाँचें',
  'payout.subtitle': 'CSV, PDF, स्क्रीनशॉट या टेक्स्ट से ट्रिप निकालें और ₹ में कम भुगतान देखें।',
  'payout.draftDispute': 'विवाद पत्र लिखें',
  'payout.saveToCase': 'केस में सेव करें',
  'verify.title': 'फ़ाइल जाँचें',
  'verify.subtitle': 'बिना लॉगिन किए जाँचें कि कोई शिकायत फ़ाइल या सबूत बदला तो नहीं गया है।',
  'verify.intact': 'यह दस्तावेज़ असली और सुरक्षित है',
  'verify.mismatch': 'इस फ़ाइल में बदलाव किया गया है',
  'verify.notFound': 'कोई मिलता रिकॉर्ड नहीं मिला',
  'nav.collectiveRadar': 'राइडर पैटर्न',
  'collective.title': 'राइडर पैटर्न',
  'collective.subtitle': 'देखें कि क्या उसी ऐप के बाकी राइडरों को भी यही समस्या आ रही है। कोई निजी जानकारी नहीं दिखती।',
  'voice.title': 'बोलकर बताएँ क्या हुआ',
  'voice.subtitle': 'हिंदी, मराठी या अंग्रेज़ी में बोलें — हम फ़ॉर्म अपने आप भर देंगे।',
  'trust.chainIntact': 'रिकॉर्ड इतिहास सुरक्षित है',
  'trust.chainBroken': 'रिकॉर्ड इतिहास की जाँच विफल',
  'policy.watcherTitle': 'ऑटो-जाँच सेटिंग्स',
};

const MR: Record<TranslationKey, string> = {
  'nav.home': 'होम',
  'nav.moreTools': 'इतर टूल्स',
  'nav.newReport': 'तक्रार नोंदवा',
  'nav.myCases': 'माझे केसेस',
  'nav.protectionTools': 'इतर टूल्स',
  'nav.docScanner': 'कागदपत्र प्रश्नोत्तरे',
  'nav.policyRadar': 'पॉलिसी अलर्ट',
  'nav.payoutAuditor': 'पेआउट तपासा',
  'nav.reportGenerator': 'पत्र लिहा',
  'nav.riderCam': 'पुरावा कॅमेरा',
  'nav.verifyDossier': 'फाईल तपासा',
  'nav.sos': 'आपत्कालीन SOS',
  'nav.signOut': 'साइन आउट',
  'nav.tools': 'टूल्स',
  'nav.installApp': 'GigShield इन्स्टॉल करा',
  'home.title': 'आज आम्ही काय मदत करू?',
  'home.subtitle': 'खालील पर्याय निवडा. तुमची सर्व माहिती खाजगी राहते.',
  'home.actionReportTitle': 'समस्या नोंदवा',
  'home.actionReportDesc': 'बोलून किंवा लिहून सांगा आणि फोटो, स्क्रीनशॉट किंवा पावती जोडा.',
  'home.actionPayoutTitle': 'माझा पेआउट तपासा',
  'home.actionPayoutDesc': 'पेआउट स्लिप जोडून कमी मिळालेले रुपये तपासा.',
  'home.actionCasesTitle': 'माझे खुले केसेस',
  'home.actionCasesDesc': 'अपडेट्स, मुदत आणि तक्रार PDF पहा.',
  'home.moreTitle': 'इतर संरक्षण टूल्स',
  'home.openCasesCount': 'खुला केस',
  'home.noOpenCases': 'सध्या कोणताही खुला केस नाही',
  'home.noticeHeading': 'एकदा पाहून घ्या',
  'auth.stepLabel': 'पायरी 1 · सुरक्षित लॉगिन',
  'auth.heading': 'तुमचे कार्यक्षेत्र उघडा',
  'auth.subheading': 'ईमेलने लॉगिन करा किंवा एका क्लिकमध्ये सँपल कार्यक्षेत्र उघडा.',
  'auth.signInTab': 'लॉगिन',
  'auth.createAccountTab': 'नवीन खाते',
  'auth.emailLabel': 'ईमेल पत्ता',
  'auth.passwordLabel': 'पासवर्ड',
  'auth.nameLabel': 'तुमचे नाव',
  'auth.signInBtn': 'लॉगिन करा',
  'auth.createBtn': 'खाते तयार करा',
  'auth.judgeDemoBtn': 'जज डेमो सँडबॉक्स उघडा',
  'auth.judgeDemoHint': 'पुरावे, पेआउट तपासणी आणि पडताळण्यायोग्य PDF सह तयार Swiggy केस उघडा.',
  'auth.noOtpNote': 'OTP ची गरज नाही. तुमचा पासवर्ड सुरक्षित ठेवला जातो.',
  'auth.verifyLink': 'तक्रार फाईल तपासा',
  'auth.heroTag': 'कामगार मदत व पुरावा',
  'auth.heroTitle1': 'स्पष्ट नोंदवा.',
  'auth.heroTitle2': 'प्रत्येक रुपयाचा पुरावा द्या.',
  'auth.heroBody':
    'बोलून किंवा लिहून तक्रार नोंदवा, कमी मिळालेले रुपये शोधा, पुरावे खाजगी ठेवा आणि तपासता येणारी PDF तयार करा.',
  'sandbox.banner': 'जज डेमो सँडबॉक्स — सँपल कार्यक्षेत्र. कधीही रीसेट करा.',
  'sandbox.reset': 'डेमो रीसेट करा',
  'status.draft': 'मसुदा',
  'status.filed': 'दाखल',
  'status.escalated': 'एस्केलेटेड',
  'status.resolved': 'निराकरण झाले',
  'cases.title': 'माझे केसेस',
  'cases.subtitle': 'स्थिती, मुदत, पॉलिसी अलर्ट, पुरावे आणि तक्रार फाईल पहा.',
  'cases.newReport': 'तक्रार नोंदवा',
  'cases.allStatuses': 'सर्व स्थिती',
  'cases.policyRiskBadge': 'या प्लॅटफॉर्मसाठी पॉलिसी अलर्ट आहे',
  'cases.exportDossier': 'डोजियर PDF निर्यात करा',
  'sos.title': 'आपत्कालीन SOS',
  'sos.subtitle': 'कोणताही विलंब नाही. थेट फोन डायलर उघडतो.',
  'sos.call112': '112 वर कॉल करा (आपत्कालीन)',
  'sos.offlineReady': 'ऑफलाइन वापरासाठी सुरक्षित',
  'sos.offlineActive': 'ऑफलाइन मोड सक्रिय',
  'sos.findLocation': 'माझे ठिकाण शोधा',
  'sos.nearbyHelp': 'जवळची मदत शोधा',
  'sos.saveNote': 'फोनवर नोंद जतन करा',
  'sos.directoryTitle': 'पडताळलेले आपत्कालीन व मदत क्रमांक (भारत)',
  'payout.title': 'माझा पेआउट तपासा',
  'payout.subtitle': 'CSV, PDF, स्क्रीनशॉट किंवा मजकुरातून ट्रिप काढा आणि ₹ मध्ये तफावत पहा.',
  'payout.draftDispute': 'तक्रार पत्र लिहा',
  'payout.saveToCase': 'केसमध्ये जतन करा',
  'verify.title': 'फाईल तपासा',
  'verify.subtitle': 'लॉगिन न करता तपासा की तक्रार फाईल किंवा पुरावा बदलला गेलेला नाही.',
  'verify.intact': 'ही फाईल खरी आणि सुरक्षित आहे',
  'verify.mismatch': 'ही फाईल बदलण्यात आली आहे',
  'verify.notFound': 'जुळणारा रेकॉर्ड सापडला नाही',
  'nav.collectiveRadar': 'रायडर पॅटर्न',
  'collective.title': 'रायडर पॅटर्न',
  'collective.subtitle': 'इतर रायडरांनाही अशीच समस्या येत आहे का ते पहा. कोणतीही वैयक्तिक माहिती दाखवली जात नाही.',
  'voice.title': 'काय घडले ते बोलून सांगा',
  'voice.subtitle': 'हिंदी, मराठी किंवा इंग्रजीत बोला — आम्ही फॉर्म आपोआप भरून देऊ.',
  'trust.chainIntact': 'नोंदींचा इतिहास सुरक्षित आहे',
  'trust.chainBroken': 'नोंदींची तपासणी अयशस्वी',
  'policy.watcherTitle': 'ऑटो-तपासणी सेटिंग्ज',
};

const DICTIONARIES: Record<Language, Record<TranslationKey, string>> = {
  en: EN,
  hi: HI,
  mr: MR,
};

export function t(lang: Language, key: TranslationKey): string {
  return DICTIONARIES[lang]?.[key] || EN[key] || key;
}
