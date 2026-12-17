import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import {
  FREE_DISCOVERY_AREAS,
  buildFreePortalShortcuts,
  classifyImportBatch,
  parseBulkPropertyFileContent,
  parseSmartPropertyText,
} from '../lib/smartPropertyParser';
import { getMissingRequiredFields, lead, valid } from '../lib/importLeads';
import type { AdminPropertyRecord } from '../types/property';

function buildMinimalZip(entries: Array<{ name: string; content: string }>): Uint8Array {
  const chunks: Buffer[] = [];
  const centralDir: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const rawBuf = Buffer.from(entry.content, 'utf8');
    const compBuf = deflateRawSync(rawBuf);

    const local = Buffer.alloc(30 + nameBuf.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(8, 8); // deflate
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(compBuf.length, 18);
    local.writeUInt32LE(rawBuf.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 10);
    cd.writeUInt32LE(compBuf.length, 20);
    cd.writeUInt32LE(rawBuf.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);

    chunks.push(local, compBuf);
    centralDir.push(cd);
    offset += local.length + compBuf.length;
  }

  const cdBuf = Buffer.concat(centralDir);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(cdBuf.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return new Uint8Array(Buffer.concat([...chunks, cdBuf, eocd]));
}

test('extracts English WhatsApp property message cleanly without inventing missing fields', () => {
  const msg =
    '2BHK semi furnished flat for rent in Sunita Park, Wadgaon Sheri. Rent 24000, deposit 50000, no brokerage. 3rd floor out of 5, 820 sqft carpet, 2 bathrooms, 1 balcony, lift & covered parking, available immediately. Owner: Amit Deshmukh 9823012345 https://example.org/post?utm_source=wa';
  const res = parseSmartPropertyText(msg);
  assert.equal(res.rows.length, 1);
  const row = res.rows[0];
  assert.equal(row.type, '2BHK');
  assert.equal(row.furnishing, 'Semi-Furnished');
  assert.equal(row.location, 'Wadgaon Sheri');
  assert.equal(row.society, 'Sunita Park');
  assert.equal(row.rent, '24000');
  assert.equal(row.deposit, '50000');
  assert.equal(row.brokerage, '0');
  assert.equal(row.floor, '3/5');
  assert.equal(row.area, '820');
  assert.equal(row.baths, '2');
  assert.equal(row.balconies, '1');
  assert.equal(row.available, 'Immediate');
  assert.equal(row.name, 'Amit Deshmukh');
  assert.equal(row.mobile, '9823012345');
  assert.equal(row.source, 'https://example.org/post');
  assert.match(row.amenities, /Lift/);
  assert.match(row.amenities, /Covered Parking/);
  assert.equal(valid(row), true);
});

test('extracts Hinglish rental post and leaves truly missing fields empty', () => {
  const msg =
    '1BHK fully furnished flat Viman Nagar me khali hai. Kiraya 21k, deposit 45k, zero dalali, turant available. WiFi, AC. Sampark: Neha Kulkarni +91 9765011223';
  const res = parseSmartPropertyText(msg);
  assert.equal(res.rows.length, 1);
  const row = res.rows[0];
  assert.equal(row.type, '1BHK');
  assert.equal(row.furnishing, 'Fully Furnished');
  assert.equal(row.location, 'Viman Nagar');
  assert.equal(row.rent, '21000');
  assert.equal(row.deposit, '45000');
  assert.equal(row.brokerage, '0');
  assert.equal(row.available, 'Immediate');
  assert.equal(row.name, 'Neha Kulkarni');
  assert.equal(row.mobile, '9765011223');
  // Missing baths, balconies, society, source MUST stay empty (never invented)
  assert.equal(row.baths, '');
  assert.equal(row.balconies, '');
  assert.equal(row.society, '');
  assert.equal(row.source, '');
  assert.equal(valid(row), false);
  const missing = getMissingRequiredFields(row).map((m) => m.key);
  assert.deepEqual(missing.sort(), ['balconies', 'baths']);
});

test('extracts Devanagari Hindi rental advertisement with Devanagari numerals', () => {
  const msg =
    'खराडी में गार्नेट पार्क सोसायटी में 2BHK सेमी फर्निश्ड फ्लैट किराए पर उपलब्ध है। किराया २८०००, डिपॉज़िट ६००००, बिना ब्रोकरेज, तुरंत उपलब्ध। 4वीं मंजिल, 900 वर्ग फुट, 2 बाथरूम, 2 बालकनी, लिफ्ट, पार्किंग। मालिक: राजेश पाटील 9890123456';
  const res = parseSmartPropertyText(msg);
  assert.equal(res.rows.length, 1);
  const row = res.rows[0];
  assert.equal(row.location, 'Kharadi');
  assert.equal(row.type, '2BHK');
  assert.equal(row.furnishing, 'Semi-Furnished');
  assert.equal(row.rent, '28000');
  assert.equal(row.deposit, '60000');
  assert.equal(row.brokerage, '0');
  assert.equal(row.floor, '4');
  assert.equal(row.area, '900');
  assert.equal(row.baths, '2');
  assert.equal(row.balconies, '2');
  assert.equal(row.available, 'Immediate');
  assert.equal(row.mobile, '9890123456');
  assert.match(row.amenities, /Lift/);
  assert.match(row.amenities, /Parking/);
});

test('splits multiple listings separated by --- in a single paste', () => {
  const multi = [
    '1BHK unfurnished in Mundhwa, rent 16000, mobile 9811122233',
    '---',
    '3BHK fully furnished in Lohegaon, rent 35k, mobile 9822233344',
  ].join('\n');
  const res = parseSmartPropertyText(multi);
  assert.equal(res.rows.length, 2);
  assert.equal(res.rows[0].location, 'Mundhwa');
  assert.equal(res.rows[0].rent, '16000');
  assert.equal(res.rows[1].location, 'Lohegaon');
  assert.equal(res.rows[1].rent, '35000');
});

test('parses JSON, CSV with quoted commas, and real ZIP-compressed XLSX spreadsheets', async () => {
  const jsonRes = await parseBulkPropertyFileContent(
    'batch.json',
    undefined,
    JSON.stringify([
      {
        Locality: 'Chandan Nagar',
        'Property Type': '2 BHK',
        'Monthly Rent': '22k',
        'Security Deposit': '44000',
        'Owner Name': 'Suresh',
        Phone: '+91 9823000011',
      },
    ]),
  );
  assert.equal(jsonRes.format, 'json');
  assert.equal(jsonRes.rows.length, 1);
  assert.equal(jsonRes.rows[0].location, 'Chandan Nagar');
  assert.equal(jsonRes.rows[0].type, '2BHK');
  assert.equal(jsonRes.rows[0].rent, '22000');

  const csv = [
    'Location,Society,Flat Type,Monthly Rent,Amenities,Mobile',
    'Kharadi,"Eon Homes, Phase 2",2BHK,29000,"Lift, Gym, Parking",9823098230',
  ].join('\n');
  const csvRes = await parseBulkPropertyFileContent('flats.csv', undefined, csv);
  assert.equal(csvRes.format, 'csv');
  assert.equal(csvRes.rows.length, 1);
  assert.equal(csvRes.rows[0].society, 'Eon Homes, Phase 2');
  assert.equal(csvRes.rows[0].amenities, 'Lift, Gym, Parking');

  const xlsxBytes = buildMinimalZip([
    {
      name: 'xl/sharedStrings.xml',
      content:
        '<sst><si><t>Location</t></si><si><t>Type</t></si><si><t>Rent</t></si><si><t>Mobile</t></si><si><t>Viman Nagar</t></si><si><t>1BHK</t></si></sst>',
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content:
        '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>' +
        '<row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>20000</v></c><c r="D2" t="inlineStr"><is><t>9876543210</t></is></c></row>' +
        '</sheetData></worksheet>',
    },
  ]);
  const xlsxRes = await parseBulkPropertyFileContent('import.xlsx', xlsxBytes);
  assert.equal(xlsxRes.format, 'xlsx');
  assert.equal(xlsxRes.rows.length, 1);
  assert.equal(xlsxRes.rows[0].location, 'Viman Nagar');
  assert.equal(xlsxRes.rows[0].type, '1BHK');
  assert.equal(xlsxRes.rows[0].rent, '20000');
  assert.equal(xlsxRes.rows[0].mobile, '9876543210');
});

test('detects duplicates across batch, wb_imports queue, and existing catalog properties', () => {
  const baseLead = lead({
    location: 'Kharadi',
    society: 'Ganga Constella',
    type: '2BHK',
    rent: '30000',
    mobile: '9823011122',
  });
  const catalog: AdminPropertyRecord[] = [
    {
      id: 'WB-1001',
      dbId: 1,
      propertyCode: 'WB-1001',
      title: '2BHK in Ganga Constella',
      propertyType: '2BHK',
      locality: 'Kharadi',
      subLocality: 'Kharadi',
      localitySlug: 'kharadi',
      societyName: 'Ganga Constella',
      publicAreaNote: 'Kharadi',
      coordinates: { lat: 18.55, lng: 73.94 },
      monthlyRent: 30000,
      securityDeposit: 60000,
      brokerageStatus: 'No Brokerage',
      brokerageAmount: 0,
      maintenanceCharges: undefined,
      furnishing: 'Semi-Furnished',
      carpetArea: '850',
      builtUpArea: undefined,
      floorNumber: '4',
      totalFloors: '12',
      floorInfo: '4 of 12',
      facing: undefined,
      bathrooms: 2,
      bathroomType: '2 Bathrooms',
      balconies: 1,
      parking: 'Covered',
      waterAvailability: '24x7',
      liftAvailability: 'Yes',
      suitableFor: 'Family',
      availableFrom: 'Immediate',
      availabilityLabel: 'Available',
      listingStatus: 'active',
      isDemoListing: false,
      workflowStatus: 'Available',
      submitterName: 'Owner',
      submitterMobile: '9823011122',
      submitterWhatsapp: '9823011122',
      submitterRole: 'Owner',
      rejectionReason: null,
      shortDescription: 'Nice flat',
      fullDescription: 'Nice 2BHK flat in Kharadi',
      additionalNotes: '',
      facilities: [],
      images: [],
      submittedAt: new Date().toISOString(),
      approvedAt: null,
      updatedAt: new Date().toISOString(),
    },
  ];

  const classified = classifyImportBatch([baseLead, baseLead], [], catalog);
  assert.equal(classified[0].duplicate.inBatch, false);
  assert.equal(classified[0].duplicate.catalogMatchCode, 'WB-1001');
  assert.equal(classified[1].duplicate.inBatch, true);
});

test('builds direct HTTPS free portal shortcuts for all 4 portals across all 6 Pune localities', () => {
  assert.equal(FREE_DISCOVERY_AREAS.length, 6);
  for (const area of FREE_DISCOVERY_AREAS) {
    const links = buildFreePortalShortcuts(area, '2BHK');
    assert.deepEqual(
      links.map((l) => l.id),
      ['magicbricks', '99acres', 'housing', 'nobroker'],
    );
    for (const link of links) {
      assert.ok(link.url.startsWith('https://'), `${link.id} url must be https`);
    }
  }
});
