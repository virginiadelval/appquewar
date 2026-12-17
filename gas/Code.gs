/**
 * Quewar Outdoors — Backend Google Apps Script
 * Almacena todo el ecosistema en Google Drive (productos, stock, insumos, pedidos, calendario interno y finanzas).
 */

const DB_FILE_NAME = 'quewar_calculadora_db.json';
const ORDERS_SPREADSHEET_ID = '1NAI7j9nbk-i5hsnoIIt64d6G4RM85TWHtND4skD_Sg4';
const ORDERS_SHEET_NAME = 'Pedidos';
const ORDER_DETAILS_SHEET_NAME = 'DetallePedidos';
const ORDERS_MIGRATED_PROPERTY = 'ORDERS_SHEETS_MIGRATED';
const ORDER_HEADERS = ['id', 'fechaCreacion', 'fechaEntrega', 'cliente', 'whatsapp', 'envio', 'adelanto', 'total', 'estado', 'notas', 'creadoPor'];
const ORDER_DETAIL_HEADERS = ['pedidoId', 'productoId', 'producto', 'cantidad', 'precioUnitario', 'colorNotas', 'subtotal'];
const DRIVE_FOLDER_ID_PROPERTY = 'DRIVE_FOLDER_ID';
const USERS_SPREADSHEET_ID_PROPERTY = 'USERS_SPREADSHEET_ID';
const ADMIN_SETUP_KEY_PROPERTY = 'ADMIN_SETUP_KEY';
const USERS_SPREADSHEET_NAME = 'usuarios';
const PASSWORD_HASH_ITERATIONS = 60000;
const SESSION_TTL_SECONDS = 21600;
const USER_ROLES = { ADMIN: 'admin', ORDERS: 'pedidos' };
const USER_HEADERS = ['id', 'nombre', 'apellido', 'email', 'salt', 'passwordHash', 'rol', 'activo', 'creado'];

function doGet(e) {
  if (e && e.parameter && e.parameter.bridge === '1') {
    return HtmlService.createHtmlOutputFromFile('bridge')
      .setTitle('Quewar · Conexión privada')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
  }

  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('Quewar Outdoors · Calculadora de Costos, Pedidos y Finanzas');
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getTargetFolder_() {
  var folderId = PropertiesService.getScriptProperties().getProperty(DRIVE_FOLDER_ID_PROPERTY);
  if (!folderId) {
    throw new Error('Falta configurar DRIVE_FOLDER_ID en las propiedades del script.');
  }
  return DriveApp.getFolderById(folderId);
}

function getOrdersSheets_() {
  var spreadsheet = SpreadsheetApp.openById(ORDERS_SPREADSHEET_ID);
  var ordersSheet = spreadsheet.getSheetByName(ORDERS_SHEET_NAME) || spreadsheet.insertSheet(ORDERS_SHEET_NAME);
  var detailsSheet = spreadsheet.getSheetByName(ORDER_DETAILS_SHEET_NAME) || spreadsheet.insertSheet(ORDER_DETAILS_SHEET_NAME);
  ensureSheetHeaders_(ordersSheet, ORDER_HEADERS);
  ensureSheetHeaders_(detailsSheet, ORDER_DETAIL_HEADERS);
  return { spreadsheet: spreadsheet, orders: ordersSheet, details: detailsSheet };
}

function ensureSheetHeaders_(sheet, expectedHeaders) {
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.setFrozenRows(1);
    return;
  }
  var headers = sheet.getRange(1, 1, 1, expectedHeaders.length).getValues()[0];
  if (expectedHeaders.some(function (header, index) { return headers[index] !== header; })) {
    throw new Error('Los encabezados de la pestaña ' + sheet.getName() + ' no coinciden con el esquema de Quewar; no se modificaron los datos.');
  }
}

function spreadsheetText_(value) {
  var text = String(value == null ? '' : value);
  return /^[=+\-@]/.test(text) ? "'" + text : text;
}

function spreadsheetDate_(value, timezone) {
  if (value instanceof Date && !isNaN(value.getTime())) {
    return Utilities.formatDate(value, timezone, 'yyyy-MM-dd');
  }
  return String(value || '').trim();
}

function readOrdersFromSheets_(sheets) {
  var ordersSheet = sheets.orders;
  var detailsSheet = sheets.details;
  var itemMap = {};
  var timezone = sheets.spreadsheet.getSpreadsheetTimeZone();

  if (detailsSheet.getLastRow() > 1) {
    detailsSheet.getRange(2, 1, detailsSheet.getLastRow() - 1, ORDER_DETAIL_HEADERS.length).getValues()
      .forEach(function (row) {
        var orderId = String(row[0] || '');
        if (!orderId) return;
        if (!itemMap[orderId]) itemMap[orderId] = [];
        itemMap[orderId].push({
          productId: String(row[1] || ''),
          name: String(row[2] || ''),
          qty: Math.max(0, Number(row[3] || 0)),
          unitPrice: Math.max(0, Number(row[4] || 0)),
          colorNota: String(row[5] || '')
        });
      });
  }

  if (ordersSheet.getLastRow() < 2) return [];
  return ordersSheet.getRange(2, 1, ordersSheet.getLastRow() - 1, ORDER_HEADERS.length).getValues()
    .filter(function (row) { return String(row[0] || '') !== ''; })
    .map(function (row) {
      return {
        id: String(row[0]),
        createdAt: spreadsheetDate_(row[1], timezone),
        fechaEntrega: spreadsheetDate_(row[2], timezone),
        cliente: String(row[3] || ''),
        whatsapp: String(row[4] || ''),
        envio: Math.max(0, Number(row[5] || 0)),
        adelanto: Math.max(0, Number(row[6] || 0)),
        total: Math.max(0, Number(row[7] || 0)),
        status: row[8] === 'entregado' || row[8] === 'en_proceso' ? row[8] : 'pendiente',
        notas: String(row[9] || ''),
        createdBy: String(row[10] || ''),
        items: itemMap[String(row[0])] || []
      };
    });
}

function writeOrdersToSheets_(sheets, orders, actorEmail) {
  var orderRows = [];
  var detailRows = [];
  orders.forEach(function (order) {
    var orderId = spreadsheetText_(order.id);
    orderRows.push([
      orderId,
      spreadsheetText_(order.createdAt || ''),
      spreadsheetText_(order.fechaEntrega || ''),
      spreadsheetText_(order.cliente || ''),
      spreadsheetText_(order.whatsapp || ''),
      Math.max(0, Number(order.envio || 0)),
      Math.max(0, Number(order.adelanto || 0)),
      Math.max(0, Number(order.total || 0)),
      order.status === 'entregado' || order.status === 'en_proceso' ? order.status : 'pendiente',
      spreadsheetText_(order.notas || ''),
      spreadsheetText_(order.createdBy || actorEmail || '')
    ]);
    (Array.isArray(order.items) ? order.items : []).forEach(function (item) {
      var quantity = Math.max(0, Number(item.qty || 0));
      var unitPrice = Math.max(0, Number(item.unitPrice || 0));
      detailRows.push([
        orderId,
        spreadsheetText_(item.productId || ''),
        spreadsheetText_(item.name || ''),
        quantity,
        unitPrice,
        spreadsheetText_(item.colorNota || ''),
        quantity * unitPrice
      ]);
    });
  });

  sheets.details.clearContents();
  sheets.details.getRange(1, 1, 1, ORDER_DETAIL_HEADERS.length).setValues([ORDER_DETAIL_HEADERS]);
  sheets.details.setFrozenRows(1);
  if (detailRows.length) {
    sheets.details.getRange(2, 1, detailRows.length, ORDER_DETAIL_HEADERS.length).setValues(detailRows);
  }

  sheets.orders.clearContents();
  sheets.orders.getRange(1, 1, 1, ORDER_HEADERS.length).setValues([ORDER_HEADERS]);
  sheets.orders.setFrozenRows(1);
  if (orderRows.length) {
    sheets.orders.getRange(2, 1, orderRows.length, ORDER_HEADERS.length).setValues(orderRows);
  }
}

function loadOrdersWithMigration_(sheets, legacyOrders) {
  var properties = PropertiesService.getScriptProperties();
  var orders = readOrdersFromSheets_(sheets);
  if (properties.getProperty(ORDERS_MIGRATED_PROPERTY) !== 'true') {
    if (orders.length === 0 && Array.isArray(legacyOrders) && legacyOrders.length) {
      writeOrdersToSheets_(sheets, legacyOrders, '');
      orders = readOrdersFromSheets_(sheets);
    }
    properties.setProperty(ORDERS_MIGRATED_PROPERTY, 'true');
  }
  return orders;
}

function getUsersSheet_(createIfMissing) {
  var properties = PropertiesService.getScriptProperties();
  var spreadsheetId = properties.getProperty(USERS_SPREADSHEET_ID_PROPERTY);
  var spreadsheet = null;

  if (spreadsheetId) {
    spreadsheet = SpreadsheetApp.openById(spreadsheetId);
  } else {
    var files = getTargetFolder_().getFilesByName(USERS_SPREADSHEET_NAME);
    if (files.hasNext()) {
      spreadsheet = SpreadsheetApp.openById(files.next().getId());
    } else if (createIfMissing) {
      spreadsheet = SpreadsheetApp.create(USERS_SPREADSHEET_NAME);
      DriveApp.getFileById(spreadsheet.getId()).moveTo(getTargetFolder_());
    } else {
      return null;
    }
    properties.setProperty(USERS_SPREADSHEET_ID_PROPERTY, spreadsheet.getId());
  }

  var sheet = spreadsheet.getSheetByName(USERS_SPREADSHEET_NAME) || spreadsheet.getSheets()[0];
  if (!sheet) throw new Error('No se encontró la hoja de usuarios.');
  if (sheet.getName() !== USERS_SPREADSHEET_NAME) sheet.setName(USERS_SPREADSHEET_NAME);

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]);
    sheet.setFrozenRows(1);
  } else {
    var headers = sheet.getRange(1, 1, 1, USER_HEADERS.length).getValues()[0];
    if (USER_HEADERS.some(function (header, index) { return headers[index] !== header; })) {
      throw new Error('La hoja usuarios tiene encabezados inesperados; no se modificó.');
    }
  }
  return sheet;
}

function getUserRecords_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  return sheet.getRange(2, 1, sheet.getLastRow() - 1, USER_HEADERS.length).getValues().map(function (row) {
    return {
      id: String(row[0] || ''),
      firstName: String(row[1] || ''),
      lastName: String(row[2] || ''),
      email: String(row[3] || '').toLowerCase(),
      salt: String(row[4] || ''),
      passwordHash: String(row[5] || ''),
      role: String(row[6] || ''),
      active: row[7] === true || String(row[7]).toLowerCase() === 'true',
      createdAt: row[8] instanceof Date ? row[8].toISOString() : String(row[8] || '')
    };
  });
}

function publicUser_(user) {
  return {
    id: user.id,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    role: user.role,
    active: user.active,
    createdAt: user.createdAt
  };
}

function getAuthStatus() {
  var users = getUserRecords_(getUsersSheet_(false));
  return { setupRequired: users.length === 0 };
}

function setupFirstAdmin(setupKey, userData) {
  var input = validateUserInput_(userData, true);
  var properties = PropertiesService.getScriptProperties();
  var configuredKey = properties.getProperty(ADMIN_SETUP_KEY_PROPERTY) || '';
  if (configuredKey.length < 32 || !constantTimeEquals_(String(setupKey || ''), configuredKey)) {
    throw new Error('Clave de configuración inválida o no configurada.');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('No se pudo completar el alta. Intenta nuevamente.');
  try {
    if (getUserRecords_(getUsersSheet_(false)).length > 0) {
      throw new Error('La configuración inicial ya fue completada.');
    }
    var sheet = getUsersSheet_(true);
    var user = appendUser_(sheet, input, USER_ROLES.ADMIN);
    properties.deleteProperty(ADMIN_SETUP_KEY_PROPERTY);
    return createSession_(user);
  } finally {
    lock.releaseLock();
  }
}

function login(email, password) {
  var normalizedEmail = String(email || '').trim().toLowerCase();
  var cache = CacheService.getScriptCache();
  var attemptKey = loginCacheKey_('attempts:', normalizedEmail);
  var lockoutKey = loginCacheKey_('lockout:', normalizedEmail);
  if (cache.get(lockoutKey)) throw new Error('Correo o clave incorrectos. Espera 15 minutos antes de volver a intentar.');

  var sheet = getUsersSheet_(false);
  var user = getUserRecords_(sheet).filter(function (record) {
    return record.email === normalizedEmail;
  })[0];
  var salt = user ? user.salt : Utilities.base64Encode(Utilities.newBlob('quewar-invalid-user').getBytes());
  var suppliedHash = derivePasswordHash_(String(password || ''), salt);
  if (!user || !user.active || !constantTimeEquals_(suppliedHash, user.passwordHash)) {
    var attempts = Number(cache.get(attemptKey) || 0) + 1;
    cache.put(attemptKey, String(attempts), 900);
    if (attempts >= 5) {
      cache.put(lockoutKey, '1', 900);
      cache.remove(attemptKey);
    }
    throw new Error('Correo o clave incorrectos.');
  }

  cache.remove(attemptKey);
  cache.remove(lockoutKey);
  return createSession_(user);
}

function getCurrentUser(token) {
  return { user: publicUser_(requireSession_(token)) };
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove(sessionCacheKey_(String(token)));
  return { ok: true };
}

function listUsers(token) {
  requireRole_(token, USER_ROLES.ADMIN);
  return { users: getUserRecords_(getUsersSheet_(false)).map(publicUser_) };
}

function setUserActive(token, userId, active) {
  var actor = requireRole_(token, USER_ROLES.ADMIN);
  var targetId = String(userId || '').trim();
  if (!targetId) throw new Error('Selecciona un usuario válido.');
  if (typeof active !== 'boolean') throw new Error('El estado del usuario no es válido.');

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('No se pudo actualizar el usuario. Intenta nuevamente.');
  try {
    actor = requireRole_(token, USER_ROLES.ADMIN);
    var sheet = getUsersSheet_(false);
    var users = getUserRecords_(sheet);
    var targetIndex = users.findIndex(function (user) { return user.id === targetId; });
    if (targetIndex < 0) throw new Error('No se encontró el usuario seleccionado.');

    var target = users[targetIndex];
    if (!active && target.id === actor.id) {
      throw new Error('No puedes desactivar tu propia cuenta.');
    }
    if (!active && target.active && target.role === USER_ROLES.ADMIN) {
      var activeAdminCount = users.filter(function (user) {
        return user.active && user.role === USER_ROLES.ADMIN;
      }).length;
      if (activeAdminCount <= 1) {
        throw new Error('No se puede desactivar al último administrador activo.');
      }
    }

    if (target.active !== active) {
      sheet.getRange(targetIndex + 2, 8).setValue(active);
      target.active = active;
    }
    return { user: publicUser_(target) };
  } finally {
    lock.releaseLock();
  }
}

function createUser(token, userData) {
  requireRole_(token, USER_ROLES.ADMIN);
  var input = validateUserInput_(userData, false);
  var role = String(userData.role || '');
  if (role !== USER_ROLES.ADMIN && role !== USER_ROLES.ORDERS) {
    throw new Error('Selecciona un perfil válido.');
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) throw new Error('No se pudo crear el usuario. Intenta nuevamente.');
  try {
    var sheet = getUsersSheet_(true);
    if (getUserRecords_(sheet).some(function (user) { return user.email === input.email; })) {
      throw new Error('Ya existe una cuenta con ese correo.');
    }
    return { user: publicUser_(appendUser_(sheet, input, role)) };
  } finally {
    lock.releaseLock();
  }
}

function validateUserInput_(userData, isInitialAdmin) {
  if (!userData || typeof userData !== 'object') throw new Error('Completa los datos del usuario.');
  var firstName = String(userData.firstName || '').trim();
  var lastName = String(userData.lastName || '').trim();
  var email = String(userData.email || '').trim().toLowerCase();
  var password = String(userData.password || '');

  if (!firstName || firstName.length > 80 || !lastName || lastName.length > 80) {
    throw new Error('Ingresa nombre y apellido (máximo 80 caracteres cada uno).');
  }
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Ingresa un correo válido.');
  }
  if (password.length < 12 || password.length > 256) {
    throw new Error('La clave debe tener entre 12 y 256 caracteres.');
  }
  if (isInitialAdmin && String(userData.role || USER_ROLES.ADMIN) !== USER_ROLES.ADMIN) {
    throw new Error('La primera cuenta debe ser administradora.');
  }
  return { firstName: firstName, lastName: lastName, email: email, password: password };
}

function appendUser_(sheet, input, role) {
  var salt = Utilities.base64Encode(Utilities.newBlob(Utilities.getUuid() + Utilities.getUuid()).getBytes());
  var createdAt = new Date();
  var user = {
    id: Utilities.getUuid(),
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    salt: salt,
    passwordHash: derivePasswordHash_(input.password, salt),
    role: role,
    active: true,
    createdAt: createdAt.toISOString()
  };
  sheet.appendRow([
    user.id, user.firstName, user.lastName, user.email, user.salt,
    user.passwordHash, user.role, user.active, createdAt
  ]);
  return user;
}

function createSession_(user) {
  var token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put(sessionCacheKey_(token), JSON.stringify(publicUser_(user)), SESSION_TTL_SECONDS);
  return { token: token, user: publicUser_(user), expiresIn: SESSION_TTL_SECONDS };
}

function requireSession_(token) {
  var tokenValue = String(token || '');
  if (tokenValue.length < 32 || tokenValue.length > 128) throw new Error('La sesión venció. Inicia sesión nuevamente.');
  var cached = CacheService.getScriptCache().get(sessionCacheKey_(tokenValue));
  if (!cached) throw new Error('La sesión venció. Inicia sesión nuevamente.');
  var sessionUser = JSON.parse(cached);
  var activeUser = getUserRecords_(getUsersSheet_(false)).filter(function (user) {
    return user.id === sessionUser.id && user.active;
  })[0];
  if (!activeUser) {
    CacheService.getScriptCache().remove(sessionCacheKey_(tokenValue));
    throw new Error('La cuenta está inactiva. Contacta al administrador.');
  }
  return activeUser;
}

function requireRole_(token, requiredRole) {
  var user = requireSession_(token);
  if (user.role !== requiredRole) throw new Error('No tienes permiso para realizar esta acción.');
  return user;
}

// PBKDF2-HMAC-SHA256 with a per-user salt and one 256-bit output block.
function derivePasswordHash_(password, saltBase64) {
  var key = Utilities.newBlob(password).getBytes();
  var salt = Utilities.base64Decode(saltBase64).concat([0, 0, 0, 1]);
  var block = Utilities.computeHmacSha256Signature(salt, key);
  var result = block.map(function (value) { return value & 255; });
  for (var iteration = 1; iteration < PASSWORD_HASH_ITERATIONS; iteration++) {
    block = Utilities.computeHmacSha256Signature(block, key);
    for (var byteIndex = 0; byteIndex < result.length; byteIndex++) {
      result[byteIndex] ^= block[byteIndex] & 255;
    }
  }
  return Utilities.base64Encode(result);
}

function constantTimeEquals_(left, right) {
  var a = String(left);
  var b = String(right);
  var mismatch = a.length ^ b.length;
  var length = Math.max(a.length, b.length);
  for (var index = 0; index < length; index++) {
    mismatch |= (a.charCodeAt(index) || 0) ^ (b.charCodeAt(index) || 0);
  }
  return mismatch === 0;
}

function sessionCacheKey_(token) {
  return 'session:' + token;
}

function loginCacheKey_(prefix, email) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, email);
  return prefix + Utilities.base64EncodeWebSafe(bytes).replace(/=+$/g, '');
}

/**
 * Normaliza la estructura de datos para garantizar compatibilidad con Stock, Pedidos (3 estados) e Insumos.
 */
function normalizeStateData_(rawObj) {
  if (!rawObj || typeof rawObj !== 'object') return null;

  var orders = Array.isArray(rawObj.orders) ? rawObj.orders.map(function (o) {
    var copy = Object.assign({}, o);
    if (copy.status !== 'entregado' && copy.status !== 'en_proceso') {
      copy.status = 'pendiente';
    }
    delete copy.calendarEventId;
    return copy;
  }) : [];

  var stock = Array.isArray(rawObj.stock) ? rawObj.stock.map(function (s, idx) {
    return {
      id: s.id || ('STK-' + idx),
      productId: String(s.productId || ''),
      name: String(s.name || ''),
      qty: Math.max(0, Number(s.qty || 0)),
      nota: String(s.nota || ''),
      updatedAt: String(s.updatedAt || '')
    };
  }) : [];

  return {
    version: 1,
    revision: String(rawObj.revision || ''),
    insumos: Array.isArray(rawObj.insumos) ? rawObj.insumos : [],
    products: Array.isArray(rawObj.products) ? rawObj.products : [],
    stock: stock,
    orders: orders,
    expenses: Array.isArray(rawObj.expenses) ? rawObj.expenses : [],
    fixedConfig: rawObj.fixedConfig && typeof rawObj.fixedConfig === 'object'
      ? {
          monthlyFixed: Math.max(0, Number(rawObj.fixedConfig.monthlyFixed || 0)),
          monthlyUnits: Math.max(1, Number(rawObj.fixedConfig.monthlyUnits || 20))
        }
      : { monthlyFixed: 0, monthlyUnits: 20 }
  };
}

/**
 * Carga el estado de gestión desde Drive y los pedidos desde Google Sheets.
 */
function loadAppState() {
  try {
    var folder = getTargetFolder_();
    var files = folder.getFilesByName(DB_FILE_NAME);
    var data = null;
    var updatedAt = null;
    var fileUrl = null;
    var revision = '';

    if (files.hasNext()) {
      var file = files.next();
      var raw = file.getBlob().getDataAsString('UTF-8');
      if (raw && raw.trim()) {
        data = normalizeStateData_(JSON.parse(raw));
      }
      updatedAt = file.getLastUpdated().toISOString();
      fileUrl = file.getUrl();
      revision = data && data.revision
        ? data.revision
        : 'legacy-' + file.getLastUpdated().getTime();
      if (data) data.revision = revision;
    }

    var orderSheets = getOrdersSheets_();
    var orders = loadOrdersWithMigration_(orderSheets, data ? data.orders : []);
    if (data) {
      data.orders = orders;
    } else if (orders.length) {
      data = normalizeStateData_({ orders: orders });
    }

    if (user.role === USER_ROLES.ORDERS && data) {
      data = ordersOnlyState_(data);
    }

    return {
      ok: true,
      exists: data !== null,
      data: data,
      revision: revision,
      updatedAt: updatedAt,
      fileUrl: fileUrl,
      folderName: folder.getName(),
      folderUrl: folder.getUrl()
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

function ordersOnlyState_(data) {
  return {
    version: 1,
    revision: String(data.revision || ''),
    insumos: [],
    products: (data.products || []).map(function (product) {
      return {
        id: product.id,
        name: product.name,
        cat: product.cat,
        salePrice: product.salePrice,
        isQuote: product.isQuote,
        imageUrl: product.imageUrl,
        capacity: product.capacity,
        colorsText: product.colorsText,
        description: product.description
      };
    }),
    stock: [],
    orders: Array.isArray(data.orders) ? data.orders : [],
    expenses: [],
    fixedConfig: { monthlyFixed: 0, monthlyUnits: 20 }
  };
}

/**
 * Guarda pedidos en las pestañas Pedidos/DetallePedidos y el resto del estado en Drive.
 */
function saveAppState(stateObj, expectedRevision) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    return { ok: false, error: 'La base está ocupada. Intenta guardar nuevamente.' };
  }
  try {
    var folder = getTargetFolder_();
    var fileIterator = folder.getFilesByName(DB_FILE_NAME);
    var file = fileIterator.hasNext() ? fileIterator.next() : null;
    var currentRevision = '';
    var existingState = null;
    if (file) {
      var existingText = file.getBlob().getDataAsString('UTF-8');
      if (existingText && existingText.trim()) {
        existingState = normalizeStateData_(JSON.parse(existingText));
      }
      currentRevision = existingState && existingState.revision
        ? existingState.revision
        : 'legacy-' + file.getLastUpdated().getTime();
    }

    if (String(expectedRevision || '') !== currentRevision) {
      return {
        ok: false,
        error: 'Otra persona modificó la base. Recarga la página para ver los últimos cambios antes de continuar.'
      };
    }

    var cleanState = normalizeStateData_(stateObj);
    if (!cleanState) throw new Error('Los datos recibidos no son válidos.');

    writeOrdersToSheets_(getOrdersSheets_(), cleanState.orders, 'public');
    PropertiesService.getScriptProperties().setProperty(ORDERS_MIGRATED_PROPERTY, 'true');

    cleanState.revision = Utilities.getUuid();
    var persistedState = Object.assign({}, cleanState, { orders: [] });
    var jsonText = JSON.stringify(persistedState, null, 2);

    if (file) {
      file.setContent(jsonText);
    } else {
      file = folder.createFile(DB_FILE_NAME, jsonText, MimeType.PLAIN_TEXT);
    }

    return {
      ok: true,
      savedAt: new Date().toISOString(),
      revision: cleanState.revision,
      fileUrl: file.getUrl(),
      folderUrl: folder.getUrl()
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  } finally {
    lock.releaseLock();
  }
}

/**
 * Exporta una copia de respaldo portable (QUEWAR1:...) dentro de la carpeta de Drive.
 */
function exportBackupToDrive(backupText, filename) {
  try {
    var folder = getTargetFolder_();
    var safeName = filename || ('respaldo-quewar-' + Utilities.formatDate(new Date(), 'America/Argentina/Salta', 'yyyy-MM-dd_HHmm') + '.txt');
    var file = folder.createFile(safeName, backupText, MimeType.PLAIN_TEXT);
    return {
      ok: true,
      fileName: file.getName(),
      fileUrl: file.getUrl()
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}

/**
 * Exporta un CSV (pedidos/finanzas/costos) directamente a la carpeta de Drive.
 */
function exportCsvToDrive(csvContent) {
  try {
    if (typeof csvContent !== 'string') throw new Error('El contenido CSV no es válido.');
    var folder = getTargetFolder_();
    var safeName = 'quewar-reporte-' + Utilities.formatDate(new Date(), 'America/Argentina/Salta', 'yyyy-MM-dd') + '.csv';
    var bomContent = '\uFEFF' + csvContent;
    var files = folder.getFilesByName(safeName);
    var file;
    if (files.hasNext()) {
      file = files.next();
      file.setContent(bomContent);
    } else {
      file = folder.createFile(safeName, bomContent, MimeType.CSV);
    }
    return {
      ok: true,
      fileName: file.getName(),
      fileUrl: file.getUrl()
    };
  } catch (err) {
    return {
      ok: false,
      error: err && err.message ? err.message : String(err)
    };
  }
}