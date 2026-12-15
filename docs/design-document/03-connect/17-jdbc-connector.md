# JDBC connector

Use the JDBC source to read new rows from a database table as CloudEvents. Use the JDBC sink to write incoming CloudEvents to a table.

## Read rows with the JDBC source

Set `connector.class` to `org.apache.eventmesh.connector.jdbc.source.JdbcSourceConnector` and `connector.mode` to `source`. Set `connector.jdbcUrl` to your database's JDBC URL. Both the source and the sink default to `jdbc:mysql://localhost:3306/test`.

The default `connector.query` reads up to 100 rows per poll.

```sql
SELECT * FROM events WHERE id > ? ORDER BY id LIMIT 100
```

Use unique, increasing numeric IDs. The source substitutes its current row ID for `?` before running the query. It reads the `id` and `data` columns and advances the cursor as it reads each row. For example, row 42 produces an event with ID `jdbc-42` and type `jdbc.row`.

### What happens after a restart?

On startup, the source sets its cursor to `connector.lastId` (default `0`). It keeps the current row ID in memory. The runtime can save the last published event ID, but the JDBC source cannot resume from that checkpoint.

Suppose the table still contains rows 1 through 101 and the runtime has saved `jdbc-101`. With the default query, the next read depends on the configured starting ID.

| `connector.lastId` at restart | First poll | Second poll |
| --- | --- | --- |
| `0` (default) | Rows 1 through 100 | Row 101 |
| `100` | Row 101 | No rows |

Plan for duplicate events after a restart. If you set `connector.lastId` manually, first verify that all rows through that numeric ID have been delivered. The default query skips every row up to and including that ID.

## Write events with the JDBC sink

Set `connector.class` to `org.apache.eventmesh.connector.jdbc.sink.JdbcSinkConnector` and `connector.mode` to `sink`. The sink uses the following default `connector.insertSql` statement.

```sql
INSERT INTO events (id, data) VALUES (?, ?)
```

The sink binds the CloudEvent ID as a string and the payload as bytes. If you send events from the JDBC source to this sink, make sure the destination ID column accepts values such as `jdbc-42`.
