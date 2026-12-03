//
// Stock & Sales v2 - business logic hooks
// Runs inside PocketBase (v0.23+). Reloads automatically when the file changes.
//

function normalizeDate_(value) {
    var s = String(value || '');
    if (!s) {
        var d = new Date();
        return d.toISOString().slice(0, 10) + ' 00:00:00.000Z';
    }
    var m = /^(\d{4}-\d{2}-\d{2})/.exec(s);
    return m ? m[1] + ' 00:00:00.000Z' : s;
}

function findItem_(app, id) {
    return app.findFirstRecordByFilter('items', 'id = {:id}', { id: id });
}

function stampUser_(e) {
    if (e.auth && e.auth.id) {
        e.record.set('user', e.auth.id);
    }
}

function requirePositiveQty_(e, name) {
    var qty = e.record.getFloat('qty');
    if (!qty || qty <= 0) {
        throw new BadRequestError(400, 'Quantity must be greater than zero for ' + (name || 'this record'));
    }
    return qty;
}

// ---------------- SALES ----------------

onRecordCreateRequest('sales').add(function (e) {
    var qty = requirePositiveQty_(e);

    var item = findItem_($app, e.record.getString('item'));
    if (!item) {
        throw new BadRequestError(400, 'Item not found');
    }
    var stock = item.getFloat('stock_qty');
    if (qty > stock) {
        throw new BadRequestError(400, 'Only ' + stock + ' ' + item.getString('unit') + ' of ' + item.getString('name') + ' in stock');
    }

    var price = e.record.getFloat('unit_price') || item.getFloat('price');
    e.record.set('unit_price', price);
    e.record.set('unit_cost', item.getFloat('unit_cost'));
    e.record.set('total', qty * price);
    e.record.set('item_name', item.getString('name'));
    e.record.set('date', normalizeDate_(e.record.get('date')));
    stampUser_(e);
    e.next();
});

onRecordAfterCreateSuccess('sales').add(function (e) {
    var item = findItem_($app, e.record.getString('item'));
    if (item) {
        item.set('stock_qty', item.getFloat('stock_qty') - e.record.getFloat('qty'));
        $app.save(item);
    }
    e.next();
});

// ---------------- STOCK IN ----------------

onRecordCreateRequest('stock_in').add(function (e) {
    var qty = requirePositiveQty_(e);

    var item = findItem_($app, e.record.getString('item'));
    if (!item) {
        throw new BadRequestError(400, 'Item not found');
    }
    var cost = e.record.getFloat('unit_cost') || item.getFloat('unit_cost');
    e.record.set('unit_cost', cost);
    e.record.set('item_name', item.getString('name'));
    e.record.set('date', normalizeDate_(e.record.get('date')));
    stampUser_(e);
    e.next();
});

onRecordAfterCreateSuccess('stock_in').add(function (e) {
    var item = findItem_($app, e.record.getString('item'));
    if (item) {
        item.set('stock_qty', item.getFloat('stock_qty') + e.record.getFloat('qty'));
        if (e.record.getFloat('unit_cost') > 0) {
            item.set('unit_cost', e.record.getFloat('unit_cost'));
        }
        $app.save(item);
    }
    e.next();
});

// ---------------- ADJUSTMENTS ----------------

onRecordCreateRequest('adjustments').add(function (e) {
    var qty = requirePositiveQty_(e);
    var direction = e.record.getString('direction');
    if (direction !== 'IN' && direction !== 'OUT') {
        throw new BadRequestError(400, 'Direction must be IN or OUT');
    }
    var item = findItem_($app, e.record.getString('item'));
    if (!item) {
        throw new BadRequestError(400, 'Item not found');
    }
    if (direction === 'OUT' && qty > item.getFloat('stock_qty')) {
        throw new BadRequestError(400, 'Cannot remove ' + qty + '; only ' + item.getFloat('stock_qty') + ' of ' + item.getString('name') + ' in stock');
    }
    e.record.set('item_name', item.getString('name'));
    e.record.set('date', normalizeDate_(e.record.get('date')));
    stampUser_(e);
    e.next();
});

onRecordAfterCreateSuccess('adjustments').add(function (e) {
    var item = findItem_($app, e.record.getString('item'));
    if (item) {
        var delta = e.record.getString('direction') === 'IN'
            ? e.record.getFloat('qty')
            : -e.record.getFloat('qty');
        item.set('stock_qty', item.getFloat('stock_qty') + delta);
        $app.save(item);
    }
    e.next();
});

// ---------------- EXPENSES ----------------

onRecordCreateRequest('expenses').add(function (e) {
    var amount = e.record.getFloat('amount');
    if (!amount || amount <= 0) {
        throw new BadRequestError(400, 'Amount must be greater than zero');
    }
    e.record.set('date', normalizeDate_(e.record.get('date')));
    stampUser_(e);
    e.next();
});

// ---------------- STOCK COUNT ----------------
// Counts are created server-side only (the collection createRule is locked),
// so variances and corrections are applied atomically in one transaction.

routerAdd('POST', '/api/stock-counts/apply', function (e) {
    var body = e.requestInfo().body || {};
    var date = normalizeDate_(body.date);
    var lines = body.lines || [];
    if (!lines.length) {
        throw new BadRequestError(400, 'No counted quantities submitted');
    }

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
            var item = findItem_(tx, line.item);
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
            countRec.set('user', e.auth.id);
            tx.save(countRec);

            if (variance !== 0) {
                item.set('stock_qty', counted);
                tx.save(item);

                var adj = new Record(adjCol);
                adj.set('date', date);
                adj.set('item', item.id);
                adj.set('item_name', item.getString('name'));
                adj.set('qty', Math.abs(variance));
                adj.set('direction', variance > 0 ? 'IN' : 'OUT');
                adj.set('reason', 'Stock count correction');
                adj.set('user', e.auth.id);
                tx.save(adj);

                results.push({ name: item.getString('name'), variance: variance });
            }
        });
    });

    return e.json(200, { ok: true, variances: results });
}, $apis.requireAuth());
