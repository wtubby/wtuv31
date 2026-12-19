import { WarningOutlined } from '@ant-design/icons';
import { Tooltip, theme } from 'antd';
import type { FC } from 'react';

export interface CounterpartyFields {
  main_contract_id?: number | null;
  main_client_name?: string | null;
  main_company_name?: string | null;
  sub_vendor_name?: string | null;
  sub_company_name?: string | null;
}

/**
 * 担保对手单位展示：
 * - 直接取合同上保存的对手方名称（上游=发包单位，下游=分包/供应单位）
 * - 与单位管理（company）中的当前名称不一致时提示名称已被修改
 */
const CounterpartyName: FC<{ record: CounterpartyFields }> = ({ record }) => {
  const { token } = theme.useToken();
  const isUpstream = Boolean(record.main_contract_id);
  const contractName = isUpstream
    ? record.main_client_name
    : record.sub_vendor_name;
  const companyName = isUpstream
    ? record.main_company_name
    : record.sub_company_name;
  const displayName = contractName || companyName;
  if (!displayName) {
    return <>-</>;
  }
  const nameChanged =
    Boolean(contractName && companyName) && contractName !== companyName;
  return (
    <>
      {displayName}
      {nameChanged ? (
        <Tooltip
          title={`单位名称已修改：合同记录为「${contractName}」，单位管理中当前为「${companyName}」`}
        >
          <WarningOutlined
            style={{ marginLeft: 4, color: token.colorWarning }}
          />
        </Tooltip>
      ) : null}
    </>
  );
};

export default CounterpartyName;
