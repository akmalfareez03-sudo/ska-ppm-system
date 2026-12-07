// =========================================================================
// 1. FIREBASE CLOUD FIRESTORE & AUTHENTICATION CONFIGURATION
// =========================================================================
const firebaseConfig = {
  apiKey: "AIzaSyCUTwGoGfengsUkPO5a9mF-LYm2AwgR3-s",
  authDomain: "ska-ppm-system.firebaseapp.com",
  projectId: "ska-ppm-system",
  storageBucket: "ska-ppm-system.firebasestorage.app",
  messagingSenderId: "444173274865",
  appId: "1:444173274865:web:b06e6868b759483494e350",
  measurementId: "G-LB7ZJHTM7L"
};

let db = null;
let auth = null;

try {
  firebase.initializeApp(firebaseConfig);
  db = firebase.firestore();
  auth = firebase.auth();
} catch (e) {
  console.warn("Firebase initialization error:", e);
}

// =========================================================================
// 2. ALPINE.JS PPM APPLICATION (MULTI-PAGE SUPPORT)
// =========================================================================
document.addEventListener('alpine:init', () => {
  Alpine.data('ppmApp', () => ({
    currentUser: null,
    authChecking: true,
    loginEmail: '',
    loginPassword: '',
    loginError: '',
    isLoggingIn: false,

    selectedReportType: 'CCTV',
    projectName: 'RTS LINK ICQC BUKIT CHAGAR',
    monthYear: new Date().toLocaleString('en-US', { month: 'long', year: 'numeric' }).toUpperCase(),
    currentDate: new Date().toISOString().split('T')[0],
    footerTitle: 'Maintenance Checklist / CCTV',
    footerProjectName: 'PREVENTIVE MAINTENANCE: RTS LINK ICQC BUKIT CHAGAR',
    notesDiscrepancies: 'All equipment and hardware are in good condition during preventive maintenance inspection.',

    searchQuery: '',

    categories: JSON.parse(localStorage.getItem('ppm_categories') || JSON.stringify([
      'CCTV Camera',
      'Access Control',
      'IP Phone',
      'Network Switch',
      'Server / UPS'
    ])),
    newCategoryName: '',
    selectedCategoryTab: 'All',

    newAsset: {
      tag: '',
      category: 'CCTV Camera',
      model: '',
      level: 'GF',
      location: '',
      desc: 'DOME',
      ip: ''
    },

    showEditModal: false,
    editingOriginalTag: null,
    editingAsset: {
      tag: '',
      category: '',
      model: '',
      level: '',
      location: '',
      desc: '',
      ip: ''
    },

    phones: JSON.parse(localStorage.getItem('ppm_phones') || '[]'),
    cloudConnected: false,
    isSyncing: false,

    init() {
      this.normalizeChecklistSymbols(this.phones);
      this.initAuthListener();
    },

    normalizeChecklistSymbols(list) {
      const checkKeys = [
        'cctvPhysical', 'picQuality', 'viewFocus', 'recording', 'playback', 'ptzVolt', 'ptzPattern',
        'magLock', 'readerIn', 'readerOut', 'pushBtn', 'breakGlass', 'doorSensor', 'keySwitch',
        'physicalCheck', 'callIn', 'callOut'
      ];
      list.forEach(item => {
        checkKeys.forEach(k => {
          if (item[k] === 'OK') item[k] = '✔';
          if (item[k] === 'NO') item[k] = '✖';
        });
      });
    },

    // =========================================================================
    // AUTO-REDIRECT MANAGEMENT BETWEEN LOGIN.HTML & SYSTEM PAGES
    // =========================================================================
    initAuthListener() {
      if (!auth) {
        this.authChecking = false;
        return;
      }

      const isLoginPage = window.location.pathname.toLowerCase().endsWith('login.html');

      auth.onAuthStateChanged((user) => {
        this.currentUser = user;

        if (user) {
          if (isLoginPage) {
            window.location.replace('index.html');
            return;
          }
          this.authChecking = false;
          this.initCloudListener();
        } else {
          if (!isLoginPage) {
            window.location.replace('login.html');
            return;
          }
          this.authChecking = false;
        }
      });
    },

    async loginUser() {
      if (!auth) return;
      this.loginError = '';
      this.isLoggingIn = true;

      try {
        await auth.signInWithEmailAndPassword(this.loginEmail.trim(), this.loginPassword);
        window.location.replace('index.html');
      } catch (err) {
        console.error("Sign-in error:", err);
        if (err.code === 'auth/user-not-found' || err.code === 'auth/wrong-password' || err.code === 'auth/invalid-credential') {
          this.loginError = 'Invalid email or password.';
        } else if (err.code === 'auth/too-many-requests') {
          this.loginError = 'Too many failed attempts. Please try again later.';
        } else {
          this.loginError = 'Sign-in failed: ' + err.message;
        }
      } finally {
        this.isLoggingIn = false;
      }
    },

    async logoutUser() {
      if (!auth) return;
      if (confirm('Are you sure you want to sign out of the system?')) {
        await auth.signOut();
        window.location.replace('login.html');
      }
    },

    // =========================================================================
    // CLOUD SYNC LISTENER (FIRESTORE)
    // =========================================================================
    initCloudListener() {
      if (!db || !this.currentUser) return;
      this.isSyncing = true;

      db.collection('ppm_system').doc('meta').onSnapshot(async (docSnapshot) => {
        if (docSnapshot.exists) {
          const meta = docSnapshot.data();
          const chunkCount = meta.chunkCount || 1;
          let combinedAssets = [];

          try {
            for (let i = 0; i < chunkCount; i++) {
              const chunkDoc = await db.collection('ppm_system').doc(`assets_chunk_${i}`).get();
              if (chunkDoc.exists && chunkDoc.data().items) {
                combinedAssets = combinedAssets.concat(chunkDoc.data().items);
              }
            }

            if (combinedAssets.length > 0) {
              this.normalizeChecklistSymbols(combinedAssets);
              this.phones = combinedAssets;
              localStorage.setItem('ppm_phones', JSON.stringify(this.phones));
            }
            if (meta.categories) {
              this.categories = meta.categories;
              localStorage.setItem('ppm_categories', JSON.stringify(this.categories));
            }
            if (meta.notesDiscrepancies) this.notesDiscrepancies = meta.notesDiscrepancies;
            this.cloudConnected = true;
          } catch (err) {
            console.error("Failed to fetch cloud data chunks:", err);
          }
        } else {
          if (this.phones.length > 0) {
            this.saveData();
          }
          this.cloudConnected = true;
        }
        this.isSyncing = false;
      }, (error) => {
        console.warn("Firestore connection error:", error);
        this.cloudConnected = false;
        this.isSyncing = false;
      });
    },

    async saveData() {
      localStorage.setItem('ppm_phones', JSON.stringify(this.phones));
      localStorage.setItem('ppm_categories', JSON.stringify(this.categories));

      if (!db || !this.currentUser) return;
      this.isSyncing = true;

      try {
        const chunkSize = 400;
        const totalChunks = Math.ceil(this.phones.length / chunkSize) || 1;
        const batch = db.batch();

        for (let i = 0; i < totalChunks; i++) {
          const chunkItems = this.phones.slice(i * chunkSize, (i + 1) * chunkSize);
          const chunkRef = db.collection('ppm_system').doc(`assets_chunk_${i}`);
          batch.set(chunkRef, { items: chunkItems });
        }

        const metaRef = db.collection('ppm_system').doc('meta');
        batch.set(metaRef, {
          totalAssets: this.phones.length,
          chunkCount: totalChunks,
          categories: this.categories,
          notesDiscrepancies: this.notesDiscrepancies,
          lastUpdated: firebase.firestore.FieldValue.serverTimestamp()
        });

        await batch.commit();
        this.cloudConnected = true;
      } catch (err) {
        console.error("Error saving to Firestore:", err);
        this.cloudConnected = false;
      } finally {
        this.isSyncing = false;
      }
    },

    // =========================================================================
    // EDIT & DELETE ASSET FUNCTIONS
    // =========================================================================
    openEditModal(item) {
      this.editingOriginalTag = item.tag;
      this.editingAsset = {
        tag: item.tag || '',
        category: item.category || 'CCTV Camera',
        model: item.model || '',
        level: item.level || '',
        location: item.location || '',
        desc: item.desc || '',
        ip: item.ip || ''
      };
      this.showEditModal = true;
    },

    closeEditModal() {
      this.showEditModal = false;
      this.editingOriginalTag = null;
    },

    saveEditAsset() {
      const idx = this.phones.findIndex(p => p.tag === this.editingOriginalTag);
      if (idx !== -1) {
        this.phones[idx].tag = this.editingAsset.tag.trim();
        this.phones[idx].category = this.editingAsset.category;
        this.phones[idx].model = this.editingAsset.model.trim();
        this.phones[idx].level = this.editingAsset.level.trim();
        this.phones[idx].location = this.editingAsset.location.trim();
        this.phones[idx].desc = this.editingAsset.desc.trim();
        this.phones[idx].ip = this.editingAsset.ip.trim();

        this.saveData();
        this.closeEditModal();
        alert('Asset details updated successfully!');
      } else {
        alert('Error: Asset not found!');
      }
    },

    deleteAssetByItem(item) {
      if (confirm(`Delete asset "${item.tag}" from records?`)) {
        const idx = this.phones.indexOf(item);
        if (idx !== -1) {
          this.phones.splice(idx, 1);
          this.saveData();
        }
      }
    },

    // =========================================================================
    // ASSET FILTER & SEARCH GETTERS
    // =========================================================================
    get searchResults() {
      if (!this.searchQuery.trim()) return [];
      const q = this.searchQuery.trim().toLowerCase();
      return this.phones.filter(item =>
        (item.tag && item.tag.toLowerCase().includes(q)) ||
        (item.ip && item.ip.toLowerCase().includes(q)) ||
        (item.location && item.location.toLowerCase().includes(q)) ||
        (item.model && item.model.toLowerCase().includes(q))
      );
    },

    get filteredAssetsByCategory() {
      if (this.selectedCategoryTab === 'All') return this.phones;
      return this.phones.filter(item => item.category === this.selectedCategoryTab);
    },

    get reportAssets() {
      if (this.selectedReportType === 'ACS') {
        return this.phones.filter(item => item.category === 'Access Control' || (item.tag && item.tag.includes('ACS')));
      } else if (this.selectedReportType === 'CCTV') {
        return this.phones.filter(item => item.category === 'CCTV Camera' || (item.tag && (item.tag.includes('CTV') || item.tag.includes('CAM'))));
      } else {
        return this.phones.filter(item => item.category === 'IP Phone' || (item.tag && item.tag.includes('TEL')));
      }
    },

    countByCategory(cat) {
      if (cat === 'All') return this.phones.length;
      return this.phones.filter(item => item.category === cat).length;
    },

    // =========================================================================
    // BULK CHECKLIST & CATEGORY CONTROLS
    // =========================================================================
    clearAllChecklistsBulk() {
      this.phones.forEach(item => {
        item.cctvPhysical = ''; item.picQuality = ''; item.viewFocus = '';
        item.recording = ''; item.playback = ''; item.ptzVolt = ''; item.ptzPattern = '';
        item.magLock = ''; item.readerIn = ''; item.readerOut = ''; item.pushBtn = '';
        item.breakGlass = ''; item.doorSensor = ''; item.keySwitch = '';
        item.physicalCheck = ''; item.callIn = ''; item.callOut = '';
        item.remarks = '';
      });
      this.saveData();
      alert('All checklist fields have been cleared in bulk!');
    },

    setAllChecklistsBulkOK() {
      this.phones.forEach(item => {
        const isPTZ = (item.desc && item.desc.toUpperCase().includes('PTZ')) || (item.model && item.model.toUpperCase().includes('PTZ'));
        item.cctvPhysical = '✔'; item.picQuality = '✔'; item.viewFocus = '✔';
        item.recording = '✔'; item.playback = '✔';
        item.ptzVolt = isPTZ ? '✔' : 'N/A'; item.ptzPattern = isPTZ ? '✔' : 'N/A';
        item.magLock = '✔'; item.readerIn = '✔'; item.readerOut = 'N/A';
        item.pushBtn = '✔'; item.breakGlass = '✔'; item.doorSensor = '✔'; item.keySwitch = 'N/A';
        item.physicalCheck = '✔'; item.callIn = '✔'; item.callOut = '✔';
        item.remarks = '';
      });
      this.saveData();
      alert('All checklist fields have been marked with ✔.');
    },

    addNewCategory() {
      const cat = this.newCategoryName.trim();
      if (!cat) return alert('Please enter a category name!');
      if (this.categories.includes(cat)) return alert('This category already exists!');
      this.categories.push(cat);
      this.newAsset.category = cat;
      this.newCategoryName = '';
      this.saveData();
      alert(`Category "${cat}" added successfully!`);
    },

    deleteCategory(catName) {
      const assetCount = this.countByCategory(catName);
      let msg = `Delete category "${catName}"?`;
      if (assetCount > 0) {
        msg = `Warning: There are ${assetCount} asset(s) under category "${catName}". If deleted, those assets will be moved to "Uncategorized". Continue?`;
      }

      if (confirm(msg)) {
        if (assetCount > 0) {
          this.phones.forEach(item => {
            if (item.category === catName) item.category = 'Uncategorized';
          });
          if (!this.categories.includes('Uncategorized')) this.categories.push('Uncategorized');
        }
        this.categories = this.categories.filter(c => c !== catName);
        if (this.selectedCategoryTab === catName) this.selectedCategoryTab = 'All';
        this.saveData();
      }
    },

    addSingleAsset() {
      if (!this.newAsset.tag.trim()) return alert('Please enter an Asset ID / Tagging!');

      this.phones.push({
        tag: this.newAsset.tag.trim(),
        category: this.newAsset.category,
        model: this.newAsset.model.trim() || '-',
        level: this.newAsset.level.trim() || 'GF',
        location: this.newAsset.location.trim() || 'Unspecified',
        desc: this.newAsset.desc.trim() || '-',
        ip: this.newAsset.ip.trim() || '-',
        cctvPhysical: '', picQuality: '', viewFocus: '', recording: '', playback: '', ptzVolt: '', ptzPattern: '',
        magLock: '', readerIn: '', readerOut: '', pushBtn: '', breakGlass: '', doorSensor: '', keySwitch: '',
        physicalCheck: '', callIn: '', callOut: '',
        remarks: ''
      });

      this.saveData();
      this.newAsset.tag = ''; this.newAsset.model = ''; this.newAsset.location = ''; this.newAsset.ip = '';
      alert('Asset saved to cloud successfully!');
    },

    get phonePages() {
      const pageSize = 20;
      const pages = [];
      const list = this.reportAssets;
      for (let i = 0; i < list.length; i += pageSize) {
        pages.push(list.slice(i, i + pageSize));
      }
      return pages.length ? pages : [[]];
    },

    // =========================================================================
    // MULTI-FORMAT IMPORT (EXCEL .XLSX/.XLS & WORD .DOCX WITH SHADED BLACK)
    // =========================================================================
    handleFileUpload(event) {
      const file = event.target.files[0];
      if (!file) return;

      if (file.name.toLowerCase().endsWith('.docx')) {
        this.handleDocxUpload(file, event);
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        try {
          const data = new Uint8Array(e.target.result);
          const workbook = XLSX.read(data, { type: 'array', cellDates: true });

          let addedCount = 0;
          let updatedCount = 0;

          const assetMap = new Map();
          this.phones.forEach(item => {
            if (item.tag) assetMap.set(String(item.tag).trim().toUpperCase(), item);
          });

          workbook.SheetNames.forEach(sheetName => {
            const worksheet = workbook.Sheets[sheetName];
            const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '' });
            if (!rawRows || rawRows.length === 0) return;

            let headerRowIndex = -1;
            for (let i = 0; i < Math.min(rawRows.length, 35); i++) {
              const rowStr = rawRows[i].map(c => String(c).trim().toLowerCase()).join(' ');
              if (
                rowStr.includes('asset name') ||
                rowStr.includes('new id') ||
                rowStr.includes('previous id') ||
                rowStr.includes('asset id') ||
                rowStr.includes('asset tagging') ||
                rowStr.includes('their asset')
              ) {
                headerRowIndex = i;
                break;
              }
            }

            if (headerRowIndex !== -1) {
              const headers = rawRows[headerRowIndex].map(h => String(h).trim().toLowerCase());

              for (let r = headerRowIndex + 1; r < rawRows.length; r++) {
                const rowData = rawRows[r];
                if (!rowData || rowData.length === 0) continue;

                const row = {};
                headers.forEach((head, colIdx) => {
                  if (head) row[head] = rowData[colIdx] !== undefined ? String(rowData[colIdx]).trim() : '';
                });

                if (String(row['unnamed: 0'] || '').toUpperCase() === 'SAMPLE') continue;

                const rawTag = row['asset name'] || row['new id'] || row['previous id'] || row['asset id'] || row['their asset tagging'] || row['asset tag'] || row['tag'];
                if (!rawTag || String(rawTag).trim().length < 2) continue;

                const tag = String(rawTag).trim();
                let level = row['level'] || row['floor'] || row['level / floor'] || 'GF';
                let location = row['location'] || row['device location'] || row['location name'] || 'Unspecified';

                if (row['area'] && row['area'].includes('RTS-ICQ-')) {
                  const parts = row['area'].split('-');
                  if (parts.length >= 4) {
                    level = parts[2];
                    location = parts.slice(3, parts.length - 2).join('-') || parts[3];
                  }
                }

                const ip = row['ip address'] || row['ip'] || '';
                let category = 'CCTV Camera';
                const upperSheet = sheetName.toUpperCase();
                const upperTag = tag.toUpperCase();

                if (upperSheet.includes('CCTV') || upperTag.includes('CTV') || upperTag.includes('CAM')) {
                  category = 'CCTV Camera';
                } else if (upperSheet.includes('ACS') || upperSheet.includes('ELV-000002') || upperTag.includes('ACS')) {
                  category = 'Access Control';
                } else if (upperTag.includes('TEL')) {
                  category = 'IP Phone';
                } else if (upperTag.includes('SW') || upperTag.includes('RTR')) {
                  category = 'Network Switch';
                }

                let model = '-';
                let desc = '-';

                if (category === 'CCTV Camera') {
                  model = row['asset model '] || row['asset model'] || row['device model'] || '-';
                  desc = row['asset description'] || row['asset type description'] || row['type'] || row['device type'] || '5MP Camera';
                } else if (category === 'Access Control') {
                  model = row['serial no'] || row['device model'] || row['model'] || 'Access Door';
                  desc = row['asset type description'] || row['device type'] || row['device description'] || 'Access Door';
                } else {
                  model = row['device model'] || row['phone model'] || row['model'] || '-';
                  desc = row['description'] || 'IP PHONE';
                }

                if (category && !this.categories.includes(category)) {
                  this.categories.push(category);
                }

                const assetKey = tag.toUpperCase();

                if (assetMap.has(assetKey)) {
                  const existing = assetMap.get(assetKey);
                  existing.category = category;
                  if (level && level !== 'GF') existing.level = String(level).trim();
                  if (location && location !== 'Unspecified') existing.location = String(location).trim();
                  if (model && model !== '-') existing.model = String(model).trim();
                  if (desc && desc !== '-') existing.desc = String(desc).trim();
                  if (ip) existing.ip = String(ip).trim();
                  updatedCount++;
                } else {
                  const newAssetData = {
                    tag: tag,
                    category: category,
                    level: String(level).trim(),
                    location: String(location).trim(),
                    model: String(model).trim(),
                    desc: String(desc).trim(),
                    ip: String(ip).trim(),
                    cctvPhysical: '', picQuality: '', viewFocus: '', recording: '', playback: '', ptzVolt: '', ptzPattern: '',
                    magLock: '', readerIn: '', readerOut: '', pushBtn: '', breakGlass: '', doorSensor: '', keySwitch: '',
                    physicalCheck: '', callIn: '', callOut: '',
                    remarks: ''
                  };
                  assetMap.set(assetKey, newAssetData);
                  addedCount++;
                }
              }
            }
          });

          if (addedCount === 0 && updatedCount === 0) {
            alert('No new asset records found in this file.');
            return;
          }

          this.phones = Array.from(assetMap.values());
          this.saveData();

          alert(`Excel processed successfully!\n• Sheets Processed: ${workbook.SheetNames.join(', ')}\n• Added: ${addedCount} unit(s)\n• Updated: ${updatedCount} unit(s)\n• Total Current Assets: ${this.phones.length}`);
          event.target.value = '';
        } catch (err) {
          console.error(err);
          alert('Error reading Excel file: ' + err.message);
        }
      };
      reader.readAsArrayBuffer(file);
    },

    async handleDocxUpload(file, event) {
      if (typeof JSZip === 'undefined') {
        alert('JSZip library is not loaded. Please refresh the page.');
        return;
      }

      try {
        const arrayBuffer = await file.arrayBuffer();
        const zip = await JSZip.loadAsync(arrayBuffer);
        const xmlText = await zip.file('word/document.xml').async('string');

        const parser = new DOMParser();
        const xmlDoc = parser.parseFromString(xmlText, 'application/xml');
        const rows = Array.from(xmlDoc.getElementsByTagName('w:tr'));

        const isCellShadedBlack = (tc) => {
          const shdList = tc.getElementsByTagName('w:shd');
          if (!shdList || shdList.length === 0) return false;
          const fill = (shdList[0].getAttribute('w:fill') || '').toUpperCase().replace('#', '');
          if (!fill || fill === 'AUTO' || fill === 'FFFFFF' || fill === 'DCF2FD' || fill === 'ECF7FE' || fill === '009BE3') {
            return false;
          }
          if (/^[0-9A-F]{6}$/.test(fill)) {
            const r = parseInt(fill.substring(0, 2), 16);
            const g = parseInt(fill.substring(2, 4), 16);
            const b = parseInt(fill.substring(4, 6), 16);
            const brightness = (r * 299 + g * 587 + b * 114) / 1000;
            return brightness < 160;
          }
          return true;
        };

        const parseCheckCell = (tc) => {
          if (!tc) return '';
          const text = (tc.textContent || '').trim();
          if (text.includes('✓') || text.includes('✔') || text.toUpperCase() === 'OK') return '✔';
          if (text.includes('✖') || text.includes('✗') || text.toUpperCase() === 'NO') return '✖';
          if (text.toUpperCase() === 'N/A' || text.toUpperCase() === 'NA' || isCellShadedBlack(tc)) return 'N/A';
          return '';
        };

        const assetMap = new Map();
        this.phones.forEach(item => {
          if (item.tag) assetMap.set(String(item.tag).trim().toUpperCase(), item);
        });

        let addedCount = 0;
        let updatedCount = 0;

        rows.forEach(tr => {
          const cells = Array.from(tr.getElementsByTagName('w:tc'));
          if (cells.length < 10) return;

          const col1Text = (cells[1]?.textContent || '').trim();
          if (!/^RTS-[A-Z0-9-]+$/i.test(col1Text)) return;

          const tag = col1Text.toUpperCase();
          const isACS = tag.includes('-ACS-');
          const isCCTV = tag.includes('-CTV-') || tag.includes('-CAM-');
          const isPhone = tag.includes('-TEL-');

          let existing = assetMap.get(tag);
          if (!existing) {
            existing = {
              tag: tag,
              category: isACS ? 'Access Control' : (isCCTV ? 'CCTV Camera' : (isPhone ? 'IP Phone' : 'Access Control')),
              level: 'GF',
              location: 'Unspecified',
              model: isACS ? 'Access Door' : '-',
              desc: isACS ? 'Access Door' : '-',
              ip: '-',
              cctvPhysical: '', picQuality: '', viewFocus: '', recording: '', playback: '', ptzVolt: '', ptzPattern: '',
              magLock: '', readerIn: '', readerOut: '', pushBtn: '', breakGlass: '', doorSensor: '', keySwitch: '',
              physicalCheck: '', callIn: '', callOut: '',
              remarks: ''
            };
            assetMap.set(tag, existing);
            addedCount++;
          } else {
            updatedCount++;
          }

          if (isACS && cells.length >= 11) {
            existing.category = 'Access Control';
            existing.location = (cells[2]?.textContent || '').trim() || existing.location;
            existing.level = (cells[3]?.textContent || '').trim() || existing.level;
            existing.magLock = parseCheckCell(cells[4]);
            existing.readerIn = parseCheckCell(cells[5]);
            existing.readerOut = parseCheckCell(cells[6]);
            existing.pushBtn = parseCheckCell(cells[7]);
            existing.breakGlass = parseCheckCell(cells[8]);
            existing.doorSensor = parseCheckCell(cells[9]);
            existing.keySwitch = parseCheckCell(cells[10]);
            if (cells[11]) existing.remarks = (cells[11].textContent || '').trim();
          } else if (isCCTV && cells.length >= 13) {
            existing.category = 'CCTV Camera';
            existing.level = (cells[2]?.textContent || '').trim() || existing.level;
            existing.location = (cells[3]?.textContent || '').trim() || existing.location;
            existing.desc = (cells[4]?.textContent || '').trim() || existing.desc;
            existing.ip = (cells[5]?.textContent || '').trim() || existing.ip;
            existing.cctvPhysical = parseCheckCell(cells[6]);
            existing.picQuality = parseCheckCell(cells[7]);
            existing.viewFocus = parseCheckCell(cells[8]);
            existing.recording = parseCheckCell(cells[9]);
            existing.playback = parseCheckCell(cells[10]);
            existing.ptzVolt = parseCheckCell(cells[11]);
            existing.ptzPattern = parseCheckCell(cells[12]);
            if (cells[13]) existing.remarks = (cells[13].textContent || '').trim();
          }
        });

        if (addedCount === 0 && updatedCount === 0) {
          alert('No valid RTS asset rows were found in this Word document.');
          return;
        }

        this.phones = Array.from(assetMap.values());
        this.saveData();

        alert(`Word (.docx) Checklist imported successfully!\n• New Assets Added: ${addedCount}\n• Existing Assets Updated: ${updatedCount}\n• Total Assets: ${this.phones.length}`);
        event.target.value = '';
      } catch (err) {
        console.error('DOCX Import Error:', err);
        alert('Failed to read Word (.docx) file: ' + err.message);
      }
    },

    async clearAll() {
      if (confirm('Delete all asset records from Cloud Database?')) {
        this.phones = [];
        await this.saveData();
      }
    },

    printChecklist() {
      window.print();
    },

    // =========================================================================
    // GENERATE LANDSCAPE WORD DOCUMENT (.DOCX)
    // =========================================================================
    async downloadDocxChecklist() {
      if (typeof docx === 'undefined') {
        alert('docx library is still loading.');
        return;
      }

      const {
        Document, Packer, Paragraph, Table, TableRow, TableCell,
        TextRun, WidthType, BorderStyle, AlignmentType,
        PageOrientation, Header, Footer, ImageRun, VerticalAlign
      } = docx;

      const fetchImageBuffer = async (url) => {
        try {
          const res = await fetch(url);
          if (!res.ok) return null;
          return await res.arrayBuffer();
        } catch (e) {
          return null;
        }
      };

      const [logoSkaBuf, logoMrtsBuf, logoIjmBuf] = await Promise.all([
        fetchImageBuffer('logo_ska.png'),
        fetchImageBuffer('logo_mrts.png'),
        fetchImageBuffer('logo_ijm.png')
      ]);

      const blackBorder = {
        top: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
        bottom: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
        left: { style: BorderStyle.SINGLE, size: 4, color: "000000" },
        right: { style: BorderStyle.SINGLE, size: 4, color: "000000" }
      };

      const dashedBorder = {
        top: { style: BorderStyle.DASHED, size: 4, color: "666666" },
        bottom: { style: BorderStyle.DASHED, size: 4, color: "666666" },
        left: { style: BorderStyle.DASHED, size: 4, color: "666666" },
        right: { style: BorderStyle.DASHED, size: 4, color: "666666" }
      };

      const isCCTV = this.selectedReportType === 'CCTV';
      const isACS = this.selectedReportType === 'ACS';

      let activeHeaders = [];
      let docTitle = "";

      if (isCCTV) {
        docTitle = "CCTV SYSTEM (INTERNAL BUILDING)";
        activeHeaders = ["NO", "ASSET ID", "LEVEL", "LOCATION", "DEVICE TYPE", "IP ADDRESS", "PHYSICAL CHECK", "PICTURE QUALITY", "CAMERA VIEW FOCUS", "RECORDING", "PLAYBACK", "PTZ VOLTAGE", "PTZ PRESET & PATTERN", "REMARKS"];
      } else if (isACS) {
        docTitle = "ELECTRONIC ACCESS CARD SYSTEM";
        activeHeaders = ["NO", "ASSET ID", "LOCATION", "LEVEL", "MAGNETIC LOCK", "READER (IN)", "READER (OUT)", "EXIT PUSH BUTTON", "BREAK GLASS", "DOOR SENSOR", "KEY SWITCH", "REMARKS"];
      } else {
        docTitle = "IP PABX SYSTEM & IP PHONE";
        activeHeaders = ["NO", "ASSET ID", "LEVEL", "LOCATION", "MODEL", "DESCRIPTION", "IP ADDRESS", "PHYSICAL CHECK", "CALL IN", "CALL OUT", "REMARKS"];
      }

      const headerRow = new TableRow({
        tableHeader: true,
        cantSplit: true,
        children: activeHeaders.map(text => new TableCell({
          borders: blackBorder,
          shading: { fill: "009be3" },
          verticalAlign: VerticalAlign.CENTER,
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: text, bold: true, size: 13 })] })]
        }))
      });

      const dataRows = this.reportAssets.map((ph, idx) => {
        const defaultBg = (idx % 2 === 1) ? "ecf7fe" : "dcf2fd";
        let cells = [];

        if (isCCTV) {
          cells = [
            String(idx + 1), ph.tag || "", ph.level || "", ph.location || "",
            ph.desc || ph.model || "5MP Dome", ph.ip || "",
            ph.cctvPhysical || "", ph.picQuality || "", ph.viewFocus || "",
            ph.recording || "", ph.playback || "", ph.ptzVolt || "",
            ph.ptzPattern || "", ph.remarks || ""
          ];
        } else if (isACS) {
          cells = [
            String(idx + 1), ph.tag || "", ph.location || "", ph.level || "",
            ph.magLock || "", ph.readerIn || "", ph.readerOut || "",
            ph.pushBtn || "", ph.breakGlass || "", ph.doorSensor || "",
            ph.keySwitch || "", ph.remarks || ""
          ];
        } else {
          cells = [
            String(idx + 1), ph.tag || "", ph.level || "", ph.location || "",
            ph.model || "", ph.desc || "", ph.ip || "",
            ph.physicalCheck || "", ph.callIn || "", ph.callOut || "", ph.remarks || ""
          ];
        }

        return new TableRow({
          cantSplit: true,
          children: cells.map((txt, cIdx) => {
            const isBlackBox = txt === "N/A";
            return new TableCell({
              borders: blackBorder,
              shading: { fill: isBlackBox ? "000000" : defaultBg },
              verticalAlign: VerticalAlign.CENTER,
              children: [new Paragraph({
                alignment: (cIdx === 0 || (isCCTV ? (cIdx === 2 || cIdx >= 6) : (cIdx === 3 || cIdx >= 4))) ? AlignmentType.CENTER : AlignmentType.LEFT,
                children: [new TextRun({
                  text: isBlackBox ? "" : txt,
                  size: 12,
                  bold: cIdx === 1 || txt === "✔" || txt === "✖",
                  color: txt === "✖" ? "DC2626" : "000000"
                })]
              })]
            });
          })
        });
      });

      const headerTable = new Table({
        rows: [new TableRow({
          children: [
            new TableCell({
              borders: dashedBorder,
              width: { size: 2000, type: WidthType.DXA },
              children: [logoSkaBuf ? new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ data: logoSkaBuf, transformation: { width: 95, height: 50 } })] }) : new Paragraph("SKA")]
            }),
            new TableCell({
              borders: dashedBorder,
              width: { size: 10800, type: WidthType.DXA },
              children: [
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "SKA TECHNOLOGY SDN. BHD. (552680-M)", bold: true, size: 17 })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "No. 26, Jalan Siput Akek, Taman Billion, Cheras, 56000 Kuala Lumpur", size: 13 })] }),
                new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: "Tel: 603-9130 5371, 9131 5371 | Email: skatech@skatech.com.my", size: 13 })] })
              ]
            }),
            new TableCell({
              borders: dashedBorder,
              width: { size: 2600, type: WidthType.DXA },
              children: [new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  ...(logoMrtsBuf ? [new ImageRun({ data: logoMrtsBuf, transformation: { width: 65, height: 32 } })] : []),
                  ...(logoIjmBuf ? [new ImageRun({ data: logoIjmBuf, transformation: { width: 35, height: 32 } })] : [])
                ]
              })]
            })
          ]
        })],
        width: { size: 100, type: WidthType.PERCENTAGE }
      });

      const footerTable = new Table({
        rows: [
          new TableRow({
            children: [
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: "SKA Technology Sdn. Bhd.", bold: true, size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: `Title: ${this.footerTitle} / ${this.monthYear}`, size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: "Tested by (Signature & Name):", size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: `Date: ${this.currentDate}`, size: 13 })] })] })
            ]
          }),
          new TableRow({
            children: [
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: "Project Reference:", size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: this.footerProjectName, bold: true, size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: "Witness by (Signature & Name):", size: 13 })] })] }),
              new TableCell({ borders: blackBorder, children: [new Paragraph({ children: [new TextRun({ text: "Status: Verified", size: 13 })] })] })
            ]
          })
        ],
        width: { size: 100, type: WidthType.PERCENTAGE }
      });

      const doc = new Document({
        sections: [{
          properties: {
            page: {
              size: { orientation: PageOrientation.LANDSCAPE },
              margin: { top: 720, bottom: 720, left: 720, right: 720 }
            }
          },
          headers: { default: new Header({ children: [headerTable] }) },
          footers: { default: new Footer({ children: [footerTable] }) },
          children: [
            new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `PREVENTIVE MAINTENANCE: ${this.projectName}`, bold: true, size: 22 })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: `MAINTENANCE CHECKLIST (${this.monthYear})`, bold: true, size: 18 })] }),
            new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 200 }, children: [new TextRun({ text: docTitle, bold: true, size: 18 })] }),
            new Table({ rows: [headerRow, ...dataRows], width: { size: 100, type: WidthType.PERCENTAGE } }),
            new Paragraph({ spacing: { before: 200 }, children: [new TextRun({ text: "NOTES AND DISCREPANCIES:", bold: true, size: 15 })] }),
            new Paragraph({ children: [new TextRun({ text: this.notesDiscrepancies, size: 14 })] })
          ]
        }]
      });

      const blob = await Packer.toBlob(doc);
      saveAs(blob, `PPM_Checklist_${this.selectedReportType}_${this.monthYear.replace(/\s+/g, '_')}.docx`);
    }
  }));
});