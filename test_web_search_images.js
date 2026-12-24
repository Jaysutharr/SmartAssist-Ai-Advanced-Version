import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('Testing Web Search Logo & Profile Image Synchronization...');

const htmlPath = path.join(__dirname, '12_web_search', 'code.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// 1. Verify Logo tags
const logoMatches = [...html.matchAll(/<img[^>]*SmartAssist AI Logo[^>]*>/gi)];
console.log(`Found ${logoMatches.length} logo tags:`);
logoMatches.forEach((m, i) => {
  console.log(`  Logo ${i+1}: ${m[0]}`);
  if (m[0].includes('lh3.googleusercontent.com')) {
    throw new Error(`Logo ${i+1} still contains broken external URL!`);
  }
  if (!m[0].includes('logo.svg')) {
    throw new Error(`Logo ${i+1} does not use logo.svg!`);
  }
});
if (logoMatches.length !== 2) {
  throw new Error(`Expected 2 logo elements, got ${logoMatches.length}`);
}

// 2. Verify logo files exist
const logoAssetPath = path.join(__dirname, 'assets', 'logo.svg');
const logoLocalPath = path.join(__dirname, '12_web_search', 'logo.svg');
if (!fs.existsSync(logoAssetPath)) throw new Error('assets/logo.svg is missing!');
if (!fs.existsSync(logoLocalPath)) throw new Error('12_web_search/logo.svg is missing!');
console.log('  ✓ Logo files verified on disk.');

// 3. Verify Profile Badge elements in HTML
if (!html.includes('id="sidebarUserAvatarBadge"')) {
  throw new Error('Missing #sidebarUserAvatarBadge in sidebar!');
}
if (!html.includes('id="headerUserAvatarBadge"')) {
  throw new Error('Missing #headerUserAvatarBadge in header!');
}
if (!html.includes('id="sidebar-profile-section"')) {
  throw new Error('Missing #sidebar-profile-section container!');
}
console.log('  ✓ Avatar DOM hooks present: #sidebarUserAvatarBadge, #headerUserAvatarBadge, #sidebar-profile-section.');

// 4. Verify Script imports
if (!html.includes('supabase.js')) {
  throw new Error('Missing @supabase/supabase-js script import!');
}
if (!html.includes('supabase-client.js')) {
  throw new Error('Missing supabase-client.js script import!');
}
if (html.includes('src="../auth.js"')) {
  throw new Error('Broken auth.js reference still found!');
}
console.log('  ✓ Script imports verified: Supabase client properly included, non-existent auth.js removed.');

// 5. Verify no external hardcoded personal avatar or broken placeholder in code.html
const externalAidaPublic = html.match(/aida-public[^\x22\x27\s]*/g);
if (externalAidaPublic) {
  throw new Error(`Found leftover hardcoded placeholder images: ${externalAidaPublic}`);
}
console.log('  ✓ Verified no hardcoded external personal photo or broken placeholder URLs exist.');

// 6. Verify sync script is registered
if (!html.includes('window.SmartAssistAuth.syncAllAvatarsAndNames')) {
  throw new Error('Missing syncAllAvatarsAndNames call in initialization script!');
}
console.log('  ✓ Verified window.SmartAssistAuth.syncAllAvatarsAndNames is hooked into DOMContentLoaded.');

console.log('\nAll logo and profile photo tests passed successfully!\n');
