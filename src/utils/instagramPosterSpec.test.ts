import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_POSTER_FIELD_VISIBILITY,
  POSTER_BRAND_COLOR_PRESETS,
  POSTER_TEMPLATES,
  buildPosterFilename,
  buildPosterSpec,
  buildShortPosterHeadline,
  formatNaturalPosterDate,
  getContrastTextColor,
  mapDbThemeToDefaultTemplate,
  normalizePosterDesignConfig,
  resolveRestoredPosterDesign,
  wrapTextLines,
  type PosterDesignConfig,
  type PosterListingInput,
  type PosterTemplateId,
} from './instagramPosterSpec';

const SAMPLE_PROPERTY: PosterListingInput = {
  id: 'WB-1042',
  code: 'WB-1042',
  title: '1RK Flat Available for Rent in Warje, Pune',
  propertyType: '1RK',
  locality: 'Warje',
  city: 'Pune',
  monthlyRent: 11000,
  deposit: 25000,
  furnishing: 'Unfurnished',
  availability: '2026-12-15',
  brokerageLabel: 'Zero Brokerage',
  imageUrl: 'https://www.withbrokers.in/assets/sample.jpg',
  category: 'property',
};

const SAMPLE_ROOMMATE: PosterListingInput = {
  id: 'WB-RM-2088',
  code: 'WB-RM-2088',
  title: 'Private Room in 2BHK Flat – Kharadi, Pune',
  propertyType: '2BHK Sharing',
  locality: 'Kharadi',
  city: 'Pune',
  monthlyRent: 13500,
  deposit: 30000,
  furnishing: 'Semi-Furnished',
  availability: 'Immediate',
  brokerageLabel: 'Zero Brokerage',
  roomType: '2BHK Sharing',
  imageUrl: 'https://www.withbrokers.in/assets/room.jpg',
  category: 'room',
};

const ALLOWED_DB_THEMES = new Set(['purple', 'midnight', 'light']);
const EXPECTED_TEMPLATE_IDS: PosterTemplateId[] = [
  'royal_purple',
  'luxury_black_gold',
  'minimal_clean_white',
  'modern_real_estate',
  'bold_rent_highlight',
  'roommate_special',
];

test('defines all 6 required studio poster templates mapped strictly to legacy DB themes', () => {
  assert.equal(POSTER_TEMPLATES.length, 6);
  assert.deepEqual(
    POSTER_TEMPLATES.map((t) => t.id),
    EXPECTED_TEMPLATE_IDS
  );

  for (const template of POSTER_TEMPLATES) {
    assert.ok(
      ALLOWED_DB_THEMES.has(template.dbTheme),
      `Template ${template.id} dbTheme ${template.dbTheme} must fit Postgres CHECK constraint`
    );
    assert.match(template.defaultAccentColor, /^#[0-9A-Fa-f]{6}$/);
  }
});

test('buildPosterSpec builds valid 4:5 and 1:1 specs across all 6 templates for properties and roommates', () => {
  for (const template of POSTER_TEMPLATES) {
    for (const aspectRatio of ['4:5', '1:1'] as const) {
      const expectedDims =
        aspectRatio === '4:5' ? { width: 1080, height: 1350 } : { width: 1080, height: 1080 };

      const propSpec = buildPosterSpec(SAMPLE_PROPERTY, {
        templateId: template.id,
        aspectRatio,
      });
      assert.equal(propSpec.templateId, template.id);
      assert.deepEqual(propSpec.dimensions, expectedDims);
      assert.ok(ALLOWED_DB_THEMES.has(propSpec.theme.id));
      assert.equal(propSpec.monthlyRentAmountLabel, '₹11,000');
      assert.equal(propSpec.depositAmountLabel, '₹25,000');
      assert.equal(propSpec.availabilityLabel, '15 Dec 2026');
      assert.equal(propSpec.headline, '1RK Flat Available for Rent');
      assert.match(propSpec.filename, new RegExp(`${aspectRatio === '1:1' ? '1080x1080' : '1080x1350'}\\.jpg$`));

      const rmSpec = buildPosterSpec(SAMPLE_ROOMMATE, {
        templateId: template.id,
        aspectRatio,
      });
      assert.equal(rmSpec.isRoommate, true);
      assert.deepEqual(rmSpec.dimensions, expectedDims);
      assert.equal(rmSpec.availabilityLabel, 'Immediate');
      assert.equal(rmSpec.monthlyRentAmountLabel, '₹13,500');
    }
  }
});

test('buildShortPosterHeadline removes trailing duplicate locality and Pune without over-stripping', () => {
  assert.equal(
    buildShortPosterHeadline('1RK Flat Available for Rent in Warje, Pune', 'Warje'),
    '1RK Flat Available for Rent'
  );
  assert.equal(
    buildShortPosterHeadline('Spacious 2BHK – Baner, Pune', 'Baner'),
    'Spacious 2BHK'
  );
  assert.equal(
    buildShortPosterHeadline('Sunny Corner Studio Apartment', 'Kothrud'),
    'Sunny Corner Studio Apartment'
  );
  assert.equal(buildShortPosterHeadline('', 'Warje'), '');
});

test('formatNaturalPosterDate formats ISO dates naturally and never invents missing dates', () => {
  assert.equal(formatNaturalPosterDate('2026-12-15'), '15 Dec 2026');
  assert.equal(formatNaturalPosterDate('2027-01-05T00:00:00Z'), '5 Jan 2027');
  assert.equal(formatNaturalPosterDate('Immediate'), 'Immediate');
  assert.equal(formatNaturalPosterDate('immediately'), 'Immediate');
  assert.equal(formatNaturalPosterDate(''), '');
  assert.equal(formatNaturalPosterDate(null), '');
});

test('getContrastTextColor picks accessible foreground text for light and dark presets', () => {
  assert.equal(getContrastTextColor('#6B1CD4'), '#FFFFFF');
  assert.equal(getContrastTextColor('#1E293B'), '#FFFFFF');
  assert.equal(getContrastTextColor('#C9A227'), '#14110B');
  assert.equal(getContrastTextColor('#FFFFFF'), '#14110B');
  assert.ok(POSTER_BRAND_COLOR_PRESETS.length >= 6);
});

test('buildPosterSpec honors fieldVisibility, custom brand color, rent style, and missing optional fields', () => {
  const custom = buildPosterSpec(
    {
      id: 'WB-9001',
      code: 'WB-9001',
      title: 'Minimal Flat',
      locality: 'Wakad',
      monthlyRent: 18000,
      category: 'property',
    },
    {
      templateId: 'minimal_clean_white',
      brandColor: '#0f6b4e',
      rentHighlightStyle: 'outlined',
      fields: {
        showDeposit: false,
        showAvailability: true,
        showBrokerage: true,
        showFurnishing: false,
      },
    }
  );

  assert.equal(custom.accentColor, '#0F6B4E');
  assert.equal(custom.rentHighlightStyle, 'outlined');
  assert.equal(custom.fields.showDeposit, false);
  assert.equal(custom.fields.showAvailability, true);
  assert.equal(custom.depositAmountLabel, '');
  assert.equal(custom.furnishingLabel, '');
  assert.equal(custom.availabilityLabel, '');
  assert.equal(custom.brokerageLabel, '');
  assert.deepEqual(custom.highlights, []);
  assert.equal(DEFAULT_POSTER_FIELD_VISIBILITY.showDeposit, true);
});

test('mapDbThemeToDefaultTemplate maps legacy DB themes and roommate kind cleanly', () => {
  assert.equal(mapDbThemeToDefaultTemplate('purple', 'property'), 'royal_purple');
  assert.equal(mapDbThemeToDefaultTemplate('midnight', 'property'), 'luxury_black_gold');
  assert.equal(mapDbThemeToDefaultTemplate('light', 'property'), 'minimal_clean_white');
  assert.equal(mapDbThemeToDefaultTemplate('purple', 'roommate'), 'roommate_special');
});

test('buildPosterFilename and wrapTextLines stay bounded and deterministic', () => {
  assert.equal(
    buildPosterFilename('WB-1042', '4:5', 'luxury_black_gold'),
    'withbroker-wb-1042-luxury-black-gold-1080x1350.jpg'
  );
  const lines = wrapTextLines(
    'Ultra spacious fully furnished corner flat with terrace garden near IT Park',
    24,
    2
  );
  assert.equal(lines.length, 2);
  assert.ok(lines[1].endsWith('…'));
});

test('normalizePosterDesignConfig validates templates, hex colors, rent styles, and field visibility safely', () => {
  assert.equal(normalizePosterDesignConfig(null), null);
  assert.equal(normalizePosterDesignConfig(undefined), null);
  assert.equal(normalizePosterDesignConfig('invalid'), null);
  assert.equal(normalizePosterDesignConfig({ templateId: 'nonexistent_template' }), null);

  const sanitized = normalizePosterDesignConfig({
    templateId: 'modern_real_estate',
    brandColor: '#0f6b4e',
    rentHighlightStyle: 'outlined',
    fieldVisibility: {
      showDeposit: false,
      showAvailability: true,
      showBrokerage: 'not-a-boolean',
    },
  });
  assert.deepEqual(sanitized, {
    templateId: 'modern_real_estate',
    brandColor: '#0F6B4E',
    rentHighlightStyle: 'outlined',
    fieldVisibility: {
      showDeposit: false,
      showPropertyType: true,
      showFurnishing: true,
      showLocation: true,
      showListingId: true,
      showAvailability: true,
      showBrokerage: false,
      showContact: true,
    },
  });

  // Invalid color & rent style fall back cleanly to template defaults
  const fallbackProps = normalizePosterDesignConfig({
    templateId: 'luxury_black_gold',
    brandColor: 'gold',
    rentHighlightStyle: 'neon',
  });
  assert.equal(fallbackProps?.brandColor, '#C9A227');
  assert.equal(fallbackProps?.rentHighlightStyle, 'outlined');
});

test('resolveRestoredPosterDesign restores exact custom design across all 6 templates without clobbering overrides', () => {
  const customVis = {
    showDeposit: false,
    showPropertyType: true,
    showFurnishing: false,
    showLocation: true,
    showListingId: false,
    showAvailability: true,
    showBrokerage: true,
    showContact: false,
  };

  for (const template of POSTER_TEMPLATES) {
    const design: PosterDesignConfig = {
      templateId: template.id,
      brandColor: '#0F6B4E',
      rentHighlightStyle: template.id === 'minimal_clean_white' ? 'solid' : 'minimal',
      fieldVisibility: { ...customVis },
    };

    const restored = resolveRestoredPosterDesign({
      listingKind: template.id === 'roommate_special' ? 'roommate' : 'property',
      posterTheme: template.dbTheme,
      posterAspect: '1:1',
      posterHeadline: `Custom ${template.shortLabel} Headline`,
      posterSubheadline: 'Custom Subheadline · Baner',
      posterBadgeText: 'FEATURED',
      imageUrl: 'https://www.withbrokers.in/api/property-image/custom-photo-2',
      posterDesign: design,
    });

    assert.equal(restored.usedLegacyFallback, false);
    assert.equal(restored.templateId, template.id);
    assert.equal(restored.brandColor, '#0F6B4E');
    assert.equal(restored.rentHighlightStyle, design.rentHighlightStyle);
    assert.deepEqual(restored.fieldVisibility, customVis);
    assert.equal(restored.aspectRatio, '1:1');
    assert.equal(restored.posterHeadline, `Custom ${template.shortLabel} Headline`);
    assert.equal(restored.posterSubheadline, 'Custom Subheadline · Baner');
    assert.equal(restored.posterBadgeText, 'FEATURED');
    assert.equal(restored.imageUrl, 'https://www.withbrokers.in/api/property-image/custom-photo-2');

    // Mutating restored visibility must not leak back into source object
    restored.fieldVisibility.showDeposit = true;
    assert.equal(design.fieldVisibility.showDeposit, false);
  }
});

test('resolveRestoredPosterDesign remains backward compatible with legacy drafts lacking posterDesign', () => {
  const legacyMidnight = resolveRestoredPosterDesign({
    listingKind: 'property',
    posterTheme: 'midnight',
    posterAspect: '4:5',
    posterHeadline: 'Legacy 2BHK Baner',
    posterSubheadline: 'Baner · Semi-Furnished',
    posterBadgeText: 'Available Flat',
    imageUrl: '/api/property-image/legacy-1',
    posterDesign: null,
  });
  assert.equal(legacyMidnight.usedLegacyFallback, true);
  assert.equal(legacyMidnight.templateId, 'luxury_black_gold');
  assert.equal(legacyMidnight.brandColor, '#C9A227');
  assert.equal(legacyMidnight.rentHighlightStyle, 'outlined');
  assert.deepEqual(legacyMidnight.fieldVisibility, DEFAULT_POSTER_FIELD_VISIBILITY);
  assert.equal(legacyMidnight.imageUrl, '/api/property-image/legacy-1');

  const legacyRoommate = resolveRestoredPosterDesign({
    listingKind: 'roommate',
    posterTheme: 'purple',
    posterAspect: '1:1',
    posterHeadline: 'Legacy Roommate Wakad',
    imageUrl: '/api/property-image/legacy-rm',
  });
  assert.equal(legacyRoommate.usedLegacyFallback, true);
  assert.equal(legacyRoommate.templateId, 'roommate_special');
  assert.equal(legacyRoommate.aspectRatio, '1:1');
});
