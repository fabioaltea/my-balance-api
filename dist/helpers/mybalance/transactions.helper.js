"use strict";
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TransactionsHelper = void 0;
const google_1 = require("../google");
// Mappatura colonne (0-based) del foglio "AllTransactions" — Schema v2.
// A: description (0)
// B: category (1)
// C: amount (2)
// D: date (3)
// E: type (4)
// F: account (5)
// G: status (6)
// H: location (7)
// I: notes (8)
// J: transactionId (9)
// K: movementId (10)
// L: recurrenceId (11)
// M: recurrencePattern (12)
// N: dateAdded (13)
// O: dateModified (14)
// P: dateDeleted (15)
const COLS = {
    DESCRIPTION: 0,
    CATEGORY: 1,
    AMOUNT: 2,
    DATE: 3,
    TYPE: 4,
    ACCOUNT: 5,
    STATUS: 6,
    LOCATION: 7,
    NOTES: 8,
    TRANSACTION_ID: 9,
    MOVEMENT_ID: 10,
    RECURRENCE_ID: 11,
    RECURRENCE_PATTERN: 12,
    DATE_ADDED: 13,
    DATE_MODIFIED: 14,
    DATE_DELETED: 15,
};
// Range base usato per operazioni
const SHEET_RANGE = 'AllTransactions!A2:Z';
const SHEET_NAME = 'AllTransactions';
class TransactionsHelper {
    static pad(n) {
        return n < 10 ? '0' + n : String(n);
    }
    static formatDateOnly(dt) {
        return `${this.pad(dt.getDate())}-${this.pad(dt.getMonth() + 1)}-${dt.getFullYear()}`;
    }
    static formatDateTime(dt) {
        return `${dt.getFullYear()}-${this.pad(dt.getMonth() + 1)}-${this.pad(dt.getDate())} ${this.pad(dt.getHours())}:${this.pad(dt.getMinutes())}`;
    }
    // Accetta qualunque valore e prova a normalizzare a "in" | "out".
    // Regole:
    // 1. Se type contiene in/out/entrata/income => in
    // 2. Se contiene out/expense/uscita => out
    // 3. Altrimenti deduce da amount: negativo => out, positivo => in
    // 4. Se non deducibile ritorna stringa vuota
    static normalizeType(type, amount) {
        const raw = (type == null ? '' : String(type)).trim().toLowerCase();
        if (raw === 'in' || raw === 'entrata' || raw === 'income' || raw === 'deposit')
            return 'in';
        if (raw === 'out' || raw === 'expense' || raw === 'uscita' || raw === 'withdraw')
            return 'out';
        const num = this.parseAmountToNumber(amount);
        if (!isNaN(num)) {
            if (num < 0)
                return 'out';
            if (num >= 0)
                return 'in';
        }
        return ''; // neutro se impossibile
    }
    // Prova a interpretare qualunque formato di data plausibile e convertirlo in dd/MM/yyyy hh:mm.
    // Accetta: formato target già valido, ISO (yyyy-MM-ddTHH:mm:ssZ), yyyy-MM-dd, dd/MM/yyyy, timestamp numerico.
    // Normalizza data movimento (senza tempo) -> dd-MM-yyyy
    static normalizeMovementDate(input) {
        if (!input)
            return this.formatDateOnly(new Date());
        const raw = String(input).trim();
        if (this.DATE_ONLY_REGEX.test(raw))
            return raw; // già ok
        // dd/MM/yyyy
        const dmYSlash = /^(\d{2})\/(\d{2})\/(\d{4})$/;
        if (dmYSlash.test(raw)) {
            const [d, m, y] = raw.split('/');
            return `${d}-${m}-${y}`;
        }
        // yyyy-MM-dd
        const yMd = /^(\d{4})-(\d{2})-(\d{2})$/;
        if (yMd.test(raw)) {
            const [y, m, d] = raw.split('-');
            return `${d}-${m}-${y}`;
        }
        // Timestamp numerico
        if (/^\d{10,13}$/.test(raw)) {
            const num = raw.length === 13 ? Number(raw) : Number(raw) * 1000;
            const dt = new Date(num);
            if (!isNaN(dt.getTime()))
                return this.formatDateOnly(dt);
        }
        // ISO o altro parseable
        const dt = new Date(raw);
        if (!isNaN(dt.getTime()))
            return this.formatDateOnly(dt);
        return this.formatDateOnly(new Date());
    }
    // Normalizza meta date (dateAdded / dateModified / dateDeleted) -> dd-MM-yyyy hh:mm
    static normalizeMetaDate(input) {
        if (input === null || input === undefined)
            return '';
        const raw = String(input).trim();
        if (raw === '')
            return ''; // stringa vuota rimane vuota
        if (this.DATE_TIME_REGEX.test(raw))
            return raw; // già ok
        // dd-MM-yyyy senza tempo
        if (this.DATE_ONLY_REGEX.test(raw)) {
            return `${raw} 00:00`; // aggiunge 00:00
        }
        // dd/MM/yyyy
        const dmYSlash = /^(\d{2})\/(\d{2})\/(\d{4})$/;
        if (dmYSlash.test(raw)) {
            const [d, m, y] = raw.split('/');
            return `${d}-${m}-${y} 00:00`;
        }
        // yyyy-MM-dd (senza tempo)
        const yMd = /^(\d{4})-(\d{2})-(\d{2})$/;
        if (yMd.test(raw)) {
            const [y, m, d] = raw.split('-');
            return `${d}-${m}-${y} 00:00`;
        }
        // Timestamp numerico
        if (/^\d{10,13}$/.test(raw)) {
            const num = raw.length === 13 ? Number(raw) : Number(raw) * 1000;
            const dt = new Date(num);
            if (!isNaN(dt.getTime()))
                return this.formatDateTime(dt);
        }
        // ISO parse
        const dt = new Date(raw);
        if (!isNaN(dt.getTime()))
            return this.formatDateTime(dt);
        return this.formatDateTime(new Date());
    }
    static parseAmountToNumber(amount) {
        if (amount === null || amount === undefined)
            return NaN;
        let raw = String(amount).trim();
        // Rimuovi simboli di valuta e spazi
        raw = raw.replace(/[€\s]/g, '');
        const hasComma = raw.includes(',');
        const hasDot = raw.includes('.');
        if (hasComma && hasDot) {
            // Determina il separatore decimale come l'ultimo tra , e .
            const lastComma = raw.lastIndexOf(',');
            const lastDot = raw.lastIndexOf('.');
            if (lastComma > lastDot) {
                // EU: . migliaia, , decimali
                raw = raw.replace(/\./g, '').replace(/,/g, '.');
            }
            else {
                // US: , migliaia, . decimali
                raw = raw.replace(/,/g, '');
            }
        }
        else if (hasComma && !hasDot) {
            // Solo la virgola come decimale
            raw = raw.replace(/,/g, '.');
        }
        else if (hasDot && !hasComma) {
            // Solo il punto come decimale
            // Nessuna trasformazione necessaria
        }
        raw = raw.replace(/[^0-9.\-]/g, '');
        const num = parseFloat(raw);
        return isNaN(num) ? NaN : num;
    }
    static formatAmount(amount) {
        const num = this.parseAmountToNumber(amount);
        if (isNaN(num))
            return '';
        return num.toFixed(2); // sempre due decimali
    }
    static cleanString(v) {
        return v ? v.trim() : '';
    }
    // Converte una riga Google Sheets in ITransaction
    static rowToTransaction(row, rowIndex) {
        try {
            const transactionId = row[COLS.TRANSACTION_ID];
            if (!transactionId)
                return null; // riga vuota / non valida
            const transaction = {
                description: this.cleanString(row[COLS.DESCRIPTION]) || '',
                category: this.cleanString(row[COLS.CATEGORY]) || '',
                amount: this.cleanString(row[COLS.AMOUNT]) || '', // Mantiene la stringa originale
                date: this.normalizeMovementDate(row[COLS.DATE]),
                type: this.normalizeType(row[COLS.TYPE], this.parseAmountToNumber(row[COLS.AMOUNT])),
                account: this.cleanString(row[COLS.ACCOUNT]) || '',
                transactionId: transactionId,
                movementId: this.cleanString(row[COLS.MOVEMENT_ID]) || '',
                notes: this.cleanString(row[COLS.NOTES]) || '',
                location: this.cleanString(row[COLS.LOCATION]) || '',
                recurrenceId: this.cleanString(row[COLS.RECURRENCE_ID]) || '',
                recurrencePattern: this.cleanString(row[COLS.RECURRENCE_PATTERN]) || '',
                dateAdded: this.normalizeMetaDate(row[COLS.DATE_ADDED]),
                dateModified: this.normalizeMetaDate(row[COLS.DATE_MODIFIED]),
                dateDeleted: this.normalizeMetaDate(row[COLS.DATE_DELETED]),
                status: this.cleanString(row[COLS.STATUS]) || 'Confirmed',
            };
            return { rowIndex: rowIndex + 1, transaction }; // 1-based index per uso in range
        }
        catch (ex) {
            return null;
        }
    }
    // ===== NUOVI METODI PER GESTIONE MOVEMENTS =====
    // Converte transactions in IMovement raggruppando per movementId
    static groupTransactionsByMovement(transactions) {
        const movementMap = new Map();
        // Raggruppa per movementId
        transactions.forEach((t) => {
            if (!movementMap.has(t.movementId)) {
                movementMap.set(t.movementId, []);
            }
            movementMap.get(t.movementId).push(t);
        });
        // Converte ogni gruppo in IMovement
        return Array.from(movementMap.entries()).map(([movementId, txns]) => {
            const firstTx = txns[0];
            // Calcola la somma convertendo le stringhe amount in numeri
            const transactionsSum = txns.reduce((sum, t) => {
                const numAmount = this.parseAmountToNumber(t.amount);
                return sum + (isNaN(numAmount) ? 0 : numAmount);
            }, 0);
            return {
                movementId,
                description: firstTx.description,
                category: firstTx.category,
                date: firstTx.date,
                type: firstTx.type,
                location: firstTx.location,
                notes: firstTx.notes,
                recurrenceId: firstTx.recurrenceId,
                recurrencePattern: firstTx.recurrencePattern,
                status: firstTx.status,
                transactions: txns,
                transactionsSum,
            };
        });
    }
    // APPEND transactions (da richiesta movement)
    static appendMovement(authClient, spreadsheetId, movementRequest) {
        return __awaiter(this, void 0, void 0, function* () {
            var _a;
            // Genera movementId se non presente
            const movementId = movementRequest.movementId || this.generateMovementId();
            // Crea transactions dal movimento
            const transactions = (_a = movementRequest.transactions) === null || _a === void 0 ? void 0 : _a.map((treq) => ({
                transactionId: treq.transactionId || this.generateTransactionId(),
                movementId: movementId,
                description: treq.description || movementRequest.description,
                category: treq.category || movementRequest.category,
                amount: treq.amount, // Il frontend invia già la stringa con il segno corretto
                date: treq.date || movementRequest.date,
                type: treq.type || movementRequest.type || this.normalizeType('', treq.amount),
                account: treq.account || '',
                notes: treq.notes || movementRequest.notes || '',
                location: treq.location || movementRequest.location || '',
                recurrenceId: movementRequest.recurrenceId || '',
                recurrencePattern: movementRequest.recurrencePattern || '',
                dateAdded: this.normalizeMetaDate(new Date()),
                dateModified: this.normalizeMetaDate(new Date()),
                status: movementRequest.status || 'Confirmed',
            }));
            // Converte in righe e appende
            const values = transactions.map((t) => this.transactionToRowValidated(t));
            const body = { values };
            yield google_1.GoogleHelper.append(authClient, spreadsheetId, SHEET_RANGE, body);
            return this.groupTransactionsByMovement(transactions)[0];
        });
    }
    // LIST movements (raggruppa transactions per movementId)
    static listMovements(authClient, spreadsheetId) {
        return __awaiter(this, void 0, void 0, function* () {
            const transactions = yield this.listTransactions(authClient, spreadsheetId);
            // Raggruppa per movementId
            return this.groupTransactionsByMovement(transactions);
        });
    }
    static listTransactions(authClient, spreadsheetId, filters) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows || rows.length === 0)
                return [];
            // Converte tutte le righe in transactions
            let transactions = [];
            rows.forEach((r, i) => {
                const p = this.rowToTransaction(r, i);
                if (p && p.transaction.status !== 'DELETED') {
                    transactions.push(p.transaction);
                }
            });
            // Apply filters if provided
            if (filters) {
                transactions = this.applyFilters(transactions, filters);
            }
            return transactions;
        });
    }
    // Apply filters to transactions in-memory
    static applyFilters(transactions, filters) {
        let filtered = [...transactions];
        // Filter by date range
        if (filters.from_date) {
            const fromDate = this.parseDateForFilter(filters.from_date);
            if (fromDate) {
                filtered = filtered.filter((t) => {
                    const tDate = this.parseDateForFilter(t.date);
                    return tDate && tDate >= fromDate;
                });
            }
        }
        if (filters.to_date) {
            const toDate = this.parseDateForFilter(filters.to_date);
            if (toDate) {
                filtered = filtered.filter((t) => {
                    const tDate = this.parseDateForFilter(t.date);
                    return tDate && tDate <= toDate;
                });
            }
        }
        // Filter by account
        if (filters.account) {
            filtered = filtered.filter((t) => t.account === filters.account);
        }
        // Filter by category
        if (filters.category) {
            filtered = filtered.filter((t) => t.category === filters.category);
        }
        // Filter by type
        if (filters.type) {
            filtered = filtered.filter((t) => t.type === filters.type);
        }
        // Filter by status
        if (filters.status) {
            filtered = filtered.filter((t) => t.status === filters.status);
        }
        if (filters.search) {
            const search = filters.search.trim().toLowerCase();
            if (search) {
                filtered = filtered.filter((transaction) => [
                    transaction.description,
                    transaction.category,
                    transaction.account,
                    transaction.notes,
                    transaction.location,
                ].some((value) => value === null || value === void 0 ? void 0 : value.toLowerCase().includes(search)));
            }
        }
        if (filters.sort_by) {
            const direction = filters.sort_direction === 'asc' ? 1 : -1;
            filtered.sort((left, right) => {
                var _a, _b, _c, _d;
                if (filters.sort_by === 'amount') {
                    return ((this.parseAmountToNumber(left.amount) - this.parseAmountToNumber(right.amount)) *
                        direction);
                }
                const leftDate = (_b = (_a = this.parseDateForFilter(left.date)) === null || _a === void 0 ? void 0 : _a.getTime()) !== null && _b !== void 0 ? _b : 0;
                const rightDate = (_d = (_c = this.parseDateForFilter(right.date)) === null || _c === void 0 ? void 0 : _c.getTime()) !== null && _d !== void 0 ? _d : 0;
                return (leftDate - rightDate) * direction;
            });
        }
        // Apply offset
        if (filters.offset && filters.offset > 0) {
            filtered = filtered.slice(filters.offset);
        }
        // Apply limit only if explicitly provided (for backward compatibility)
        if (filters.limit !== undefined) {
            const limit = Math.min(filters.limit, 1000);
            if (limit > 0) {
                filtered = filtered.slice(0, limit);
            }
        }
        return filtered;
    }
    // Parse date string in dd-MM-yyyy format to Date object for filtering
    static parseDateForFilter(dateStr) {
        if (!dateStr)
            return null;
        // Handle dd-MM-yyyy format
        const match = dateStr.match(/^(\d{2})-(\d{2})-(\d{4})$/);
        if (match) {
            const [, day, month, year] = match;
            return new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
        }
        return null;
    }
    // GET movimento per movementId
    static getMovement(authClient, spreadsheetId, movementId) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows)
                return null;
            // Trova tutte le transactions con questo movementId
            const transactions = [];
            rows.forEach((r, i) => {
                if (r[COLS.MOVEMENT_ID] === movementId) {
                    const p = this.rowToTransaction(r, i);
                    if (p && p.transaction.status !== 'DELETED') {
                        transactions.push(p.transaction);
                    }
                }
            });
            if (transactions.length === 0)
                return null;
            // Crea movimento dalle transactions
            const movements = this.groupTransactionsByMovement(transactions);
            return movements.length > 0 ? movements[0] : null;
        });
    }
    // UPDATE movimento completo (update puntuale/soft-delete/create per singola transaction)
    static updateMovement(authClientClient, spreadsheetId, movementRequest) {
        return __awaiter(this, void 0, void 0, function* () {
            const movementId = movementRequest.movementId;
            if (!movementId)
                throw new Error('MovementId richiesto per update');
            const rows = yield google_1.GoogleHelper.get(authClientClient, spreadsheetId, SHEET_RANGE);
            if (!rows)
                throw new Error('Foglio vuoto');
            // Trova tutte le transactions esistenti per questo movimento
            const existingTransactionRows = new Map();
            rows.forEach((r, i) => {
                if (r[COLS.MOVEMENT_ID] === movementId &&
                    r[COLS.TRANSACTION_ID] &&
                    r[COLS.STATUS] !== 'DELETED') {
                    existingTransactionRows.set(r[COLS.TRANSACTION_ID], {
                        row: r,
                        index: i,
                    });
                }
            });
            const now = this.normalizeMetaDate(new Date());
            const updateData = [];
            const newTransactions = [];
            const hasTransactionsPayload = Array.isArray(movementRequest.transactions);
            // ID delle transactions presenti nella request (per rilevare quelle eliminate)
            const requestedTransactionIds = new Set((movementRequest.transactions || []).map((t) => t.transactionId).filter(Boolean));
            // Soft delete delle transactions non più presenti nella request
            if (hasTransactionsPayload) {
                existingTransactionRows.forEach((existing, transactionId) => {
                    if (!requestedTransactionIds.has(transactionId)) {
                        const row = [...existing.row];
                        row[COLS.STATUS] = 'DELETED';
                        row[COLS.DATE_DELETED] = now;
                        row[COLS.DATE_MODIFIED] = now;
                        // +2 because: data is fetched from A2:Z (row 2 onwards), so index 0 = row 2
                        const rowNumber = existing.index + 2;
                        const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                        updateData.push({ majorDimension: 'ROWS', range, values: [row] });
                    }
                });
            }
            if (!hasTransactionsPayload) {
                existingTransactionRows.forEach((existing) => {
                    const row = [...existing.row];
                    let hasChanges = false;
                    if (movementRequest.description !== undefined &&
                        movementRequest.description !== row[COLS.DESCRIPTION]) {
                        row[COLS.DESCRIPTION] = movementRequest.description;
                        hasChanges = true;
                    }
                    if (movementRequest.category !== undefined &&
                        movementRequest.category !== row[COLS.CATEGORY]) {
                        row[COLS.CATEGORY] = movementRequest.category;
                        hasChanges = true;
                    }
                    if (movementRequest.date !== undefined && movementRequest.date !== row[COLS.DATE]) {
                        row[COLS.DATE] = movementRequest.date;
                        hasChanges = true;
                    }
                    if (movementRequest.type !== undefined && movementRequest.type !== row[COLS.TYPE]) {
                        row[COLS.TYPE] = movementRequest.type;
                        hasChanges = true;
                    }
                    if (movementRequest.notes !== undefined && movementRequest.notes !== row[COLS.NOTES]) {
                        row[COLS.NOTES] = movementRequest.notes;
                        hasChanges = true;
                    }
                    if (movementRequest.location !== undefined &&
                        movementRequest.location !== row[COLS.LOCATION]) {
                        row[COLS.LOCATION] = movementRequest.location;
                        hasChanges = true;
                    }
                    if (movementRequest.status !== undefined && movementRequest.status !== row[COLS.STATUS]) {
                        row[COLS.STATUS] = movementRequest.status;
                        hasChanges = true;
                    }
                    if (movementRequest.recurrenceId !== undefined &&
                        movementRequest.recurrenceId !== row[COLS.RECURRENCE_ID]) {
                        row[COLS.RECURRENCE_ID] = movementRequest.recurrenceId;
                        hasChanges = true;
                    }
                    if (movementRequest.recurrencePattern !== undefined &&
                        movementRequest.recurrencePattern !== row[COLS.RECURRENCE_PATTERN]) {
                        row[COLS.RECURRENCE_PATTERN] = movementRequest.recurrencePattern;
                        hasChanges = true;
                    }
                    if (!hasChanges) {
                        return;
                    }
                    row[COLS.DATE_MODIFIED] = now;
                    // +2 because: data is fetched from A2:Z (row 2 onwards), so index 0 = row 2
                    const rowNumber = existing.index + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({ majorDimension: 'ROWS', range, values: [row] });
                });
            }
            // Processa le transactions della request
            for (const treq of movementRequest.transactions || []) {
                const isExplicitDelete = treq._operation === 'delete';
                const existing = treq.transactionId
                    ? existingTransactionRows.get(treq.transactionId)
                    : undefined;
                if (isExplicitDelete && existing) {
                    // Soft delete esplicita
                    const row = [...existing.row];
                    row[COLS.STATUS] = 'DELETED';
                    row[COLS.DATE_DELETED] = now;
                    row[COLS.DATE_MODIFIED] = now;
                    const rowNumber = existing.index + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({ majorDimension: 'ROWS', range, values: [row] });
                }
                else if (existing && !isExplicitDelete) {
                    // UPDATE puntuale della transaction esistente
                    const row = [...existing.row];
                    row[COLS.DESCRIPTION] = treq.description || movementRequest.description;
                    row[COLS.CATEGORY] = treq.category || movementRequest.category;
                    row[COLS.AMOUNT] = treq.amount;
                    row[COLS.DATE] = treq.date || movementRequest.date;
                    row[COLS.TYPE] = treq.type || movementRequest.type || this.normalizeType('', treq.amount);
                    row[COLS.ACCOUNT] = treq.account || '';
                    row[COLS.NOTES] = treq.notes || movementRequest.notes || '';
                    row[COLS.LOCATION] = treq.location || movementRequest.location || '';
                    row[COLS.STATUS] = movementRequest.status || row[COLS.STATUS];
                    row[COLS.RECURRENCE_ID] = movementRequest.recurrenceId || '';
                    row[COLS.RECURRENCE_PATTERN] = movementRequest.recurrencePattern || '';
                    row[COLS.DATE_MODIFIED] = now;
                    const rowNumber = existing.index + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({ majorDimension: 'ROWS', range, values: [row] });
                }
                else if (!isExplicitDelete) {
                    // CREATE: nuova transaction
                    newTransactions.push({
                        transactionId: this.generateTransactionId(),
                        movementId,
                        description: treq.description || movementRequest.description,
                        category: treq.category || movementRequest.category,
                        amount: treq.amount,
                        date: treq.date || movementRequest.date,
                        type: treq.type || movementRequest.type || this.normalizeType('', treq.amount),
                        account: treq.account || '',
                        notes: treq.notes || movementRequest.notes || '',
                        location: treq.location || movementRequest.location || '',
                        recurrenceId: movementRequest.recurrenceId || '',
                        recurrencePattern: movementRequest.recurrencePattern || '',
                        dateAdded: now,
                        dateModified: now,
                        status: movementRequest.status || 'Confirmed',
                    });
                }
            }
            // Esegui updates (soft delete + aggiornamenti puntuali)
            const results = [];
            if (updateData.length > 0) {
                results.push(yield google_1.GoogleHelper.update(authClientClient, spreadsheetId, updateData));
            }
            // Appendi nuove transactions
            if (newTransactions.length > 0) {
                const values = newTransactions.map((t) => this.transactionToRowValidated(t));
                results.push(yield google_1.GoogleHelper.append(authClientClient, spreadsheetId, SHEET_RANGE, { values }));
            }
            return results;
        });
    }
    static updateMovementsBatch(authClientClient, spreadsheetId, movementUpdates) {
        return __awaiter(this, void 0, void 0, function* () {
            if (movementUpdates.length === 0) {
                return { updatedMovements: 0, updatedTransactions: 0 };
            }
            const rows = yield google_1.GoogleHelper.get(authClientClient, spreadsheetId, SHEET_RANGE);
            if (!rows)
                throw new Error('Foglio vuoto');
            const updatesByMovementId = new Map(movementUpdates
                .filter((update) => update.movementId)
                .map((update) => [update.movementId, update]));
            const now = this.normalizeMetaDate(new Date());
            const updateData = [];
            const touchedMovementIds = new Set();
            rows.forEach((row, index) => {
                const movementId = row[COLS.MOVEMENT_ID];
                const update = updatesByMovementId.get(movementId);
                if (!update || row[COLS.STATUS] === 'DELETED') {
                    return;
                }
                const nextRow = [...row];
                let hasChanges = false;
                if (update.location !== undefined && update.location !== row[COLS.LOCATION]) {
                    nextRow[COLS.LOCATION] = update.location;
                    hasChanges = true;
                }
                if (!hasChanges) {
                    return;
                }
                nextRow[COLS.DATE_MODIFIED] = now;
                const rowNumber = index + 2;
                const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                updateData.push({
                    majorDimension: 'ROWS',
                    range,
                    values: [nextRow],
                });
                touchedMovementIds.add(movementId);
            });
            if (updateData.length === 0) {
                return { updatedMovements: 0, updatedTransactions: 0 };
            }
            yield google_1.GoogleHelper.update(authClientClient, spreadsheetId, updateData);
            return {
                updatedMovements: touchedMovementIds.size,
                updatedTransactions: updateData.length,
            };
        });
    }
    // DELETE (soft delete: status = DELETED + dateDeleted per tutte le transactions)
    static deleteMovement(authClient, spreadsheetId, movementId) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows)
                throw new Error('Foglio vuoto');
            const updateData = [];
            const now = this.normalizeMetaDate(new Date());
            // Trova tutte le transactions con questo movementId e marcale come DELETED
            rows.forEach((r, i) => {
                if (r[COLS.MOVEMENT_ID] === movementId && r[COLS.STATUS] !== 'DELETED') {
                    const row = [...r];
                    row[COLS.STATUS] = 'DELETED';
                    row[COLS.DATE_DELETED] = now;
                    row[COLS.DATE_MODIFIED] = now;
                    // +2 because: data is fetched from A2:Z (row 2 onwards), so index 0 = row 2
                    const rowNumber = i + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({
                        majorDimension: 'ROWS',
                        range: range,
                        values: [row],
                    });
                }
            });
            if (updateData.length === 0) {
                throw new Error('Movement non trovato o già eliminato');
            }
            return yield google_1.GoogleHelper.update(authClient, spreadsheetId, updateData);
        });
    }
    // Utility: genera un movementId univoco
    static generateMovementId() {
        return `mov${Date.now()}${Math.floor(Math.random() * 1000)}`;
    }
    // Utility: genera un transactionId univoco
    static generateTransactionId() {
        return `tx${Date.now()}${Math.floor(Math.random() * 1000)}`;
    }
    // Helper interno che converte dati già normalizzati in riga
    static transactionToRowValidated(t) {
        // Build row based on COLS mapping
        const row = new Array(16).fill(''); // 16 colonne
        row[COLS.DESCRIPTION] = t.description;
        row[COLS.CATEGORY] = t.category;
        row[COLS.AMOUNT] = t.amount; // Il frontend invia già la stringa con il segno corretto
        row[COLS.DATE] = t.date;
        row[COLS.TYPE] = t.type;
        row[COLS.ACCOUNT] = t.account;
        row[COLS.TRANSACTION_ID] = t.transactionId;
        row[COLS.MOVEMENT_ID] = t.movementId;
        row[COLS.NOTES] = t.notes;
        row[COLS.LOCATION] = t.location;
        row[COLS.RECURRENCE_ID] = t.recurrenceId;
        row[COLS.DATE_ADDED] = t.dateAdded;
        row[COLS.DATE_MODIFIED] = t.dateModified;
        row[COLS.DATE_DELETED] = t.dateDeleted || '';
        row[COLS.STATUS] = t.status;
        row[COLS.RECURRENCE_PATTERN] = t.recurrencePattern || '';
        return row;
    }
    // =================
    // UTILITY METHODS
    // =================
    /**
     * Aggiorna il nome dell'account in tutte le transazioni che lo contengono
     */
    static updateTransactionsAccountName(authClient, spreadsheetId, oldAccountName, newAccountName) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows || rows.length === 0)
                return 0;
            const updateData = [];
            const now = this.normalizeMetaDate(new Date());
            // Trova tutte le transazioni con il vecchio nome account
            rows.forEach((r, i) => {
                if (r[COLS.ACCOUNT] === oldAccountName && r[COLS.STATUS] !== 'DELETED') {
                    const row = [...r];
                    row[COLS.ACCOUNT] = newAccountName;
                    row[COLS.DATE_MODIFIED] = now;
                    // +2 because: data is fetched from A2:Z (row 2 onwards), so index 0 = row 2
                    const rowNumber = i + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({
                        majorDimension: 'ROWS',
                        range: range,
                        values: [row],
                    });
                }
            });
            if (updateData.length === 0) {
                return 0;
            }
            yield google_1.GoogleHelper.update(authClient, spreadsheetId, updateData);
            return updateData.length;
        });
    }
    /**
     * Aggiorna il nome della categoria in tutte le transazioni che lo contengono
     */
    static updateTransactionsCategoryName(authClient, spreadsheetId, oldCategoryName, newCategoryName) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows || rows.length === 0)
                return 0;
            const updateData = [];
            const now = this.normalizeMetaDate(new Date());
            rows.forEach((r, i) => {
                if (r[COLS.CATEGORY] === oldCategoryName && r[COLS.STATUS] !== 'DELETED') {
                    const row = [...r];
                    row[COLS.CATEGORY] = newCategoryName;
                    row[COLS.DATE_MODIFIED] = now;
                    const rowNumber = i + 2;
                    const range = `${SHEET_NAME}!A${rowNumber}:Z${rowNumber}`;
                    updateData.push({
                        majorDimension: 'ROWS',
                        range: range,
                        values: [row],
                    });
                }
            });
            if (updateData.length === 0) {
                return 0;
            }
            yield google_1.GoogleHelper.update(authClient, spreadsheetId, updateData);
            return updateData.length;
        });
    }
    /**
     * Estrae il numero di riga da un range di Google Sheets
     */
    static extractRowNumberFromRange(range) {
        const match = range.match(/(\d+)$/);
        return match ? match[1] : '1';
    }
    /**
     * GET /transactions/delta - Returns transactions modified since a specific timestamp
     * @param authClient - Google auth client
     * @param spreadsheetId - The spreadsheet ID
     * @param since - ISO timestamp string (e.g., "2024-12-01T10:30:00")
     * @returns Transactions modified after the given timestamp
     */
    static listTransactionsDelta(authClient, spreadsheetId, since) {
        return __awaiter(this, void 0, void 0, function* () {
            const rows = yield google_1.GoogleHelper.get(authClient, spreadsheetId, SHEET_RANGE);
            if (!rows || rows.length === 0)
                return [];
            // Parse the since parameter
            const sinceDate = new Date(since);
            if (isNaN(sinceDate.getTime())) {
                throw new Error("Invalid 'since' parameter. Expected ISO timestamp format (e.g., '2024-12-01T10:30:00' or '2024-12-01T10:30:00Z').");
            }
            // Convert all rows to transactions and filter by dateModified
            const transactions = [];
            rows.forEach((r, i) => {
                const p = this.rowToTransaction(r, i);
                if (p && p.transaction.status !== 'DELETED') {
                    // Parse dateModified (format: yyyy-MM-dd HH:mm)
                    const dateModified = this.parseMetaDateToDate(p.transaction.dateModified);
                    if (dateModified && dateModified > sinceDate) {
                        transactions.push(p.transaction);
                    }
                }
            });
            return transactions;
        });
    }
    /**
     * Parse meta date string (yyyy-MM-dd HH:mm) to Date object
     */
    static parseMetaDateToDate(dateStr) {
        if (!dateStr)
            return null;
        // Handle yyyy-MM-dd HH:mm format
        const match = dateStr.match(/^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/);
        if (match) {
            const [, year, month, day, hour, minute] = match;
            return new Date(parseInt(year), parseInt(month) - 1, parseInt(day), parseInt(hour), parseInt(minute));
        }
        return null;
    }
}
exports.TransactionsHelper = TransactionsHelper;
// Pattern riconosciuto se già nel formato desiderato yyyy-MM-dd hh:mm
TransactionsHelper.DATE_TIME_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/; // meta dates
TransactionsHelper.DATE_ONLY_REGEX = /^\d{2}-\d{2}-\d{4}$/; // movement date
//# sourceMappingURL=transactions.helper.js.map