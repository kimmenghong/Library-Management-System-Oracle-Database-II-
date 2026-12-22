const oracledb = require('oracledb');
const { DEFAULT_WEEKLY_HOURS, normalizeSchedule } = require('./openingHours');

const DEFAULT_SETTINGS = {
  MAX_BORROW_LIMIT: {
    value: 3,
    label: 'Maximum Borrow Limit',
    description: 'Maximum active books one member can borrow simultaneously.',
    text: null,
  },
  BORROW_DURATION_DAYS: {
    value: 7,
    label: 'Borrow Duration (Days)',
    description: 'Standard number of days before a borrowed book copy is due.',
    text: null,
  },
  FINE_PER_LATE_DAY: {
    value: 1,
    label: 'Daily Overdue Fine ($)',
    description: 'Fine charged for each late calendar day after due date.',
    text: null,
  },
  RESERVATION_EXPIRATION_DAYS: {
    value: 3,
    label: 'Reservation Expiration (Days)',
    description: 'Number of days an approved reservation is held before expiring.',
    text: null,
  },
  LOW_STOCK_THRESHOLD: {
    value: 2,
    label: 'Low Stock Alert Threshold',
    description: 'Available copy count that triggers a low stock system alert.',
    text: null,
  },
  LIBRARY_NAME: {
    value: 0,
    label: 'Library Organization Name',
    description: 'Official library institution name.',
    text: null,
  },
  LIBRARY_EMAIL: {
    value: 0,
    label: 'Contact Email',
    description: 'Official library notification and support email address.',
    text: null,
  },
  LIBRARY_PHONE: {
    value: 0,
    label: 'Contact Phone',
    description: 'Circulation desk direct phone line.',
    text: null,
  },
  LIBRARY_ADDRESS: {
    value: 0,
    label: 'Campus Location / Address',
    description: 'Physical building and room location on campus.',
    text: null,
  },
  LIBRARY_OPENING_HOURS: {
    value: 0,
    label: 'Opening Hours',
    description: 'Public library opening hours.',
    text: null,
  },
  LIBRARY_LOCATION_URL: {
    value: 0,
    label: 'Location Link',
    description: 'Optional map or location link for visitors.',
    text: null,
  },
  LIBRARY_WEEKLY_HOURS: {
    value: 0,
    label: 'Weekly Opening Hours',
    description: 'Weekly opening schedule in Cambodia local time.',
    text: JSON.stringify(DEFAULT_WEEKLY_HOURS),
  },
};

async function getLibrarySettings(connection) {
  const result = await connection.execute(
    `select setting_key, setting_value, setting_label, description, setting_text, updated_at
     from LIBRARY_SETTINGS
     order by setting_key`,
    [],
    { outFormat: oracledb.OUT_FORMAT_OBJECT }
  );

  const settings = {};
  for (const row of result.rows) {
    settings[row.SETTING_KEY] = {
      key: row.SETTING_KEY,
      value: Number(row.SETTING_VALUE),
      label: row.SETTING_LABEL,
      description: row.DESCRIPTION,
      text: row.SETTING_TEXT,
      updated_at: row.UPDATED_AT,
    };
  }

  for (const [key, setting] of Object.entries(DEFAULT_SETTINGS)) {
    if (!settings[key]) {
      settings[key] = {
        key,
        value: setting.value,
        label: setting.label,
        description: setting.description,
        text: setting.text,
        updated_at: null,
      };
    }
  }

  return settings;
}

async function updateLibrarySettings(connection, values) {
  const settings = await getLibrarySettings(connection);

  const numberUpdates = {
    MAX_BORROW_LIMIT: normalizePositiveInteger(values.max_borrow_limit, settings.MAX_BORROW_LIMIT?.value || 3),
    BORROW_DURATION_DAYS: normalizePositiveInteger(values.borrow_duration_days, settings.BORROW_DURATION_DAYS?.value || 7),
    FINE_PER_LATE_DAY: normalizeMoney(values.fine_per_late_day, settings.FINE_PER_LATE_DAY?.value || 1),
    RESERVATION_EXPIRATION_DAYS: normalizePositiveInteger(values.reservation_expiration_days, settings.RESERVATION_EXPIRATION_DAYS?.value || 3),
    LOW_STOCK_THRESHOLD: normalizePositiveInteger(values.low_stock_threshold, settings.LOW_STOCK_THRESHOLD?.value || 2),
  };

  for (const [key, value] of Object.entries(numberUpdates)) {
    await connection.execute(
      `update LIBRARY_SETTINGS
       set setting_value = :value,
           updated_at = sysdate
       where setting_key = :key`,
      { key, value }
    );
  }

  const textUpdates = {
    LIBRARY_NAME: values.library_name,
    LIBRARY_EMAIL: values.library_email,
    LIBRARY_PHONE: values.library_phone,
    LIBRARY_ADDRESS: values.library_address,
    LIBRARY_OPENING_HOURS: values.library_opening_hours,
    LIBRARY_LOCATION_URL: values.library_location_url,
  };

  for (const [key, text] of Object.entries(textUpdates)) {
    if (text !== undefined && text !== null) {
      await connection.execute(
        `merge into LIBRARY_SETTINGS s
         using (select :key setting_key from dual) src on (s.setting_key = src.setting_key)
         when matched then update set s.setting_text = :text, s.updated_at = sysdate
         when not matched then insert (setting_key, setting_value, setting_label, description, setting_text, updated_at)
         values (src.setting_key, 0, :label, :description, :text, sysdate)`,
        { key, text: String(text).trim(), label: DEFAULT_SETTINGS[key].label, description: DEFAULT_SETTINGS[key].description }
      );
    }
  }

  await connection.commit();
  return getLibrarySettings(connection);
}

function normalizePositiveInteger(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 1) return fallback;
  return Math.floor(parsed);
}

function normalizeMoney(value, fallback) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return fallback;
  return Math.round(parsed * 100) / 100;
}

function toClientSettings(settings) {
  return {
    max_borrow_limit: settings.MAX_BORROW_LIMIT?.value || 3,
    borrow_duration_days: settings.BORROW_DURATION_DAYS?.value || 7,
    fine_per_late_day: settings.FINE_PER_LATE_DAY?.value || 1,
    reservation_expiration_days: settings.RESERVATION_EXPIRATION_DAYS?.value || 3,
    low_stock_threshold: settings.LOW_STOCK_THRESHOLD?.value || 2,
    library_name: settings.LIBRARY_NAME?.text || '',
    library_email: settings.LIBRARY_EMAIL?.text || '',
    library_phone: settings.LIBRARY_PHONE?.text || '',
    library_address: settings.LIBRARY_ADDRESS?.text || '',
    library_opening_hours: settings.LIBRARY_OPENING_HOURS?.text || '',
    library_location_url: settings.LIBRARY_LOCATION_URL?.text || '',
    weekly_hours: normalizeSchedule(settings.LIBRARY_WEEKLY_HOURS?.text || DEFAULT_WEEKLY_HOURS),
    items: Object.values(settings),
  };
}

module.exports = {
  getLibrarySettings,
  updateLibrarySettings,
  toClientSettings,
};
