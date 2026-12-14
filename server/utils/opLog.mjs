/**
 * 写入操作日志（op_logs）。conn 为 mysql2 连接或连接池，建议在事务连接中调用。
 * @param conn 连接对象
 * @param entry { orgId, module, recordId, recordLabel, action, operator, changes }
 */
export async function writeOpLog(
  conn,
  {
    orgId = null,
    module,
    recordId,
    recordLabel = null,
    action,
    operator,
    changes = null,
  },
) {
  await conn.query(
    `INSERT INTO op_logs
       (org_id, module, record_id, record_label, action, operator_id, operator_name, changes, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [
      orgId,
      module,
      recordId,
      recordLabel,
      action,
      operator?.id ?? null,
      operator ? operator.full_name || operator.username : null,
      changes === null || changes === undefined
        ? null
        : JSON.stringify(changes),
    ],
  );
}
