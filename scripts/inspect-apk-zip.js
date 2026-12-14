const fs = require('fs');
const path = require('path');

// Plan item C3: the reference APK lives OUTSIDE the working tree to keep clones
// small. Resolution order: $APK_PATH env var → sibling external dir → repo root.
const APK_NAME = 'Xuper.Hydra.HDR.4KP.apk';
const candidates = [
    process.env.APK_PATH,
    path.join(__dirname, '..', '..', 'xupertv-external', APK_NAME),
    path.join(__dirname, '..', APK_NAME)
].filter(Boolean);

const apkPath = candidates.find(p => fs.existsSync(p));
if (!apkPath) {
    console.error(`APK not found. Looked in:\n  - ${candidates.join('\n  - ')}\n` +
        'Place the reference APK in the external folder (or set APK_PATH).');
    process.exit(1);
}

console.log('Reading APK structure...');
const buffer = fs.readFileSync(apkPath);

const files = [];
let offset = 0;
while (offset < buffer.length - 46) {
    if (buffer[offset] === 0x50 && buffer[offset+1] === 0x4B && buffer[offset+2] === 0x01 && buffer[offset+3] === 0x02) {
        const fileNameLength = buffer.readUInt16LE(offset + 28);
        const extraFieldLength = buffer.readUInt16LE(offset + 30);
        const fileCommentLength = buffer.readUInt16LE(offset + 32);
        const fileName = buffer.toString('utf8', offset + 46, offset + 46 + fileNameLength);
        files.push(fileName);
        offset += 46 + fileNameLength + extraFieldLength + fileCommentLength;
    } else {
        offset++;
    }
}

console.log(`Found ${files.length} files in APK.`);
const sortedFiles = files.sort();

fs.writeFileSync(path.join(__dirname, 'apk_files_list.txt'), sortedFiles.join('\n'), 'utf8');
console.log('Written to scripts/apk_files_list.txt');
