//
// Stock & Sales v2 - business logic hooks
// Runs inside PocketBase v0.40+. Each hook is self-contained.
//

// ---------------- SALES ----------------

onRecordCreateRequest(function (e) {
    var qty = e.record.getFloat('qty');
    if (!qty || qty <= 0) {
        throw new BadRequestError('Quantity must be greater than zero');
    }

    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (!item) {
        throw new BadRequestError('Item not found');
    }
    var stock = item.getFloat('stock_qty');
    if (qty > stock) {
        throw new BadRequestError('Only ' + stock + ' ' + item.getString('unit') + ' of ' + item.getString('name') + ' in stock');
    }

    var price = e.record.getFloat('unit_price') || item.getFloat('price');
    e.record.set('unit_price', price);
    e.record.set('unit_cost', item.getFloat('unit_cost'));
    e.record.set('total', qty * price);
    e.record.set('item_name', item.getString('name'));
    if (e.auth && e.auth.id) {
        e.record.set('staff', e.auth.getString('name') || e.auth.getString('email'));
    }
    e.next();
}, 'sales');

onRecordAfterCreateSuccess(function (e) {
    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (item) {
        item.set('stock_qty', item.getFloat('stock_qty') - e.record.getFloat('qty'));
        $app.save(item);
    }
    e.next();
}, 'sales');

// ---------------- STOCK IN ----------------

onRecordCreateRequest(function (e) {
    var qty = e.record.getFloat('qty');
    if (!qty || qty <= 0) {
        throw new BadRequestError('Quantity must be greater than zero');
    }

    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (!item) {
        throw new BadRequestError('Item not found');
    }

    e.record.set('unit_cost', e.record.getFloat('unit_cost') || item.getFloat('unit_cost'));
    e.record.set('item_name', item.getString('name'));
    if (e.auth && e.auth.id) {
        e.record.set('staff', e.auth.getString('name') || e.auth.getString('email'));
    }
    e.next();
}, 'stock_in');

onRecordAfterCreateSuccess(function (e) {
    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (item) {
        item.set('stock_qty', item.getFloat('stock_qty') + e.record.getFloat('qty'));
        if (e.record.getFloat('unit_cost') > 0) {
            item.set('unit_cost', e.record.getFloat('unit_cost'));
        }
        $app.save(item);
    }
    e.next();
}, 'stock_in');

// ---------------- ADJUSTMENTS ----------------

onRecordCreateRequest(function (e) {
    var qty = e.record.getFloat('qty');
    if (!qty || qty <= 0) {
        throw new BadRequestError('Quantity must be greater than zero');
    }
    var direction = e.record.getString('direction');
    if (direction !== 'IN' && direction !== 'OUT') {
        throw new BadRequestError('Direction must be IN or OUT');
    }

    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (!item) {
        throw new BadRequestError('Item not found');
    }
    if (direction === 'OUT' && qty > item.getFloat('stock_qty')) {
        throw new BadRequestError('Cannot remove ' + qty + '; only ' + item.getFloat('stock_qty') + ' of ' + item.getString('name') + ' in stock');
    }

    e.record.set('item_name', item.getString('name'));
    if (e.auth && e.auth.id) {
        e.record.set('staff', e.auth.getString('name') || e.auth.getString('email'));
    }
    e.next();
}, 'adjustments');

onRecordAfterCreateSuccess(function (e) {
    var item = $app.findFirstRecordByFilter('items', 'id = {:id}', { id: e.record.getString('item') });
    if (item) {
        var delta = e.record.getString('direction') === 'IN'
            ? e.record.getFloat('qty')
            : -e.record.getFloat('qty');
        item.set('stock_qty', item.getFloat('stock_qty') + delta);
        $app.save(item);
    }
    e.next();
}, 'adjustments');

// ---------------- EXPENSES ----------------

onRecordCreateRequest(function (e) {
    var amount = e.record.getFloat('amount');
    if (!amount || amount <= 0) {
        throw new BadRequestError('Amount must be greater than zero');
    }
    if (e.auth && e.auth.id) {
        e.record.set('staff', e.auth.getString('name') || e.auth.getString('email'));
    }
    e.next();
}, 'expenses');

// ---------------- USERS ----------------
// Users may edit their own profile (name, avatar, password), but nobody may
// grant themselves a different role through the API. Role changes are only
// made by the owner editing another user, or by a superuser in the dashboard.

onRecordUpdateRequest(function (e) {
    if (!e.auth || e.auth.collection().name === '_superusers') {
        e.next();
        return;
    }
    if (e.auth.id === e.record.id && e.record.getString('role') !== e.auth.getString('role')) {
        throw new BadRequestError('You cannot change your own role');
    }
    e.next();
}, 'users');

// ---------------- STOCK COUNT ----------------
// Counts are created server-side only (the collection createRule is locked),
// so variances and corrections are applied atomically in one transaction.

routerAdd('POST', '/api/stock-counts/apply', function (e) {
    var body = e.requestInfo().body || {};
    var lines = body.lines || [];
    if (!lines.length) {
        throw new BadRequestError('No counted quantities submitted');
    }

    var dateRaw = String(body.date || '');
    var dateMatch = /^(\d{4}-\d{2}-\d{2})/.exec(dateRaw);
    var date = dateMatch ? dateMatch[1] + ' 00:00:00.000Z' : (new Date()).toISOString().replace('T', ' ').slice(0, 19) + '.000Z';

    var staff = e.auth ? (e.auth.getString('name') || e.auth.getString('email')) : '';

    var results = [];
    $app.runInTransaction(function (tx) {
        var countsCol = tx.findCollectionByNameOrId('stock_counts');
        var adjCol = tx.findCollectionByNameOrId('adjustments');

        lines.forEach(function (line) {
            if (line.counted === '' || line.counted === null || line.counted === undefined) {
                return;
            }
            var counted = parseFloat(line.counted);
            if (isNaN(counted) || counted < 0) {
                return;
            }
            var item = tx.findFirstRecordByFilter('items', 'id = {:id}', { id: line.item });
            if (!item) {
                return;
            }
            var system = item.getFloat('stock_qty');
            var variance = counted - system;

            var countRec = new Record(countsCol);
            countRec.set('date', date);
            countRec.set('item', item.id);
            countRec.set('item_name', item.getString('name'));
            countRec.set('system_qty', system);
            countRec.set('counted_qty', counted);
            countRec.set('variance', variance);
            countRec.set('staff', staff);
            tx.save(countRec);

            if (variance !== 0) {
                var adj = new Record(adjCol);
                adj.set('date', date);
                adj.set('item', item.id);
                adj.set('item_name', item.getString('name'));
                adj.set('qty', Math.abs(variance));
                adj.set('direction', variance > 0 ? 'IN' : 'OUT');
                adj.set('reason', 'Stock count correction');
                adj.set('staff', staff);
                tx.save(adj);

                results.push({ name: item.getString('name'), variance: variance });
            }
        });
    });

    return e.json(200, { ok: true, variances: results });
}, $apis.requireAuth());
