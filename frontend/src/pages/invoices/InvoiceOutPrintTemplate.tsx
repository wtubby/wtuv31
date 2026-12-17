import dayjs from 'dayjs';
import { forwardRef } from 'react';
import type {
  InvoiceContractInfo,
  InvoiceDetailRecord,
} from './InvoiceDetailDrawer';

export interface InvoiceOutPrintTemplateProps {
  invoice: InvoiceDetailRecord;
  contract: InvoiceContractInfo | null;
}

const AMOUNT_FORMATTER = new Intl.NumberFormat('zh-CN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const formatAmount = (value: unknown): string => {
  if (value === null || value === undefined || value === '') return '-';
  const num = Number(value);
  if (!Number.isFinite(num)) return '-';
  return AMOUNT_FORMATTER.format(num);
};

const formatTaxRate = (rate: unknown): string => {
  if (rate === null || rate === undefined || rate === '') return '-';
  return `${rate}%`;
};

const formatPrintDate = (date?: string | null): string =>
  date ? dayjs(date).format('YYYY年MM月DD日') : '';

const PRINT_STYLES = `
  .print-template {
    font-family: '宋体', SimSun, serif;
    font-size: 14px;
    width: 100%;
    min-height: 100%;
    margin: 0;
    padding: 8mm 15mm;
    background: white;
    color: black;
    position: relative;
    box-sizing: border-box;
  }
  .print-template * {
    box-sizing: border-box;
    font-family: inherit;
  }
  .print-template h1 {
    font-size: 21px;
    font-weight: bold;
    margin: 10px 0;
    letter-spacing: 5px;
    text-align: center;
  }
  .print-template table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 0;
    table-layout: fixed;
  }
  .print-template th,
  .print-template td {
    border: 1pt solid black;
    padding: 8px 6px;
    text-align: left;
    vertical-align: middle;
    line-height: 1.5;
  }
  .print-template .cell-text {
    word-wrap: break-word;
    word-break: normal;
  }
  .print-template .cell-amount {
    white-space: nowrap;
  }
  .print-template .cell-remarks {
    word-wrap: break-word;
    word-break: break-word;
  }
  .print-template .text-center { text-align: center; }
  .print-template .text-right { text-align: right; }
  .print-template .header { text-align: center; margin-bottom: 18px; }
  .print-template .header-info {
    display: flex;
    justify-content: space-between;
    margin-bottom: 10px;
  }
  .print-template .signature-section {
    margin-top: 30px;
    display: flex;
    justify-content: space-between;
  }
  .print-template .signature-item {
    flex: 1;
    text-align: left;
    padding: 8px 0;
  }
  .print-template .col-seq { width: 5%; }
  .print-template .col-project { width: 22%; }
  .print-template .col-contract-amount { width: 32mm; }
  .print-template .col-counterparty { width: 16%; }
  .print-template .col-tax-rate { width: 7%; }
  .print-template .col-previous-invoiced { width: 32mm; }
  .print-template .col-current-invoice { width: 35mm; }
  .print-template .col-remarks { width: 12%; }
  @media print {
    @page {
      size: A4 landscape;
      margin: 6mm;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .print-template {
      display: block !important;
      width: 100% !important;
      margin: 0 !important;
      padding: 8mm 15mm !important;
      page-break-inside: avoid !important;
      background: white !important;
      font-size: 14px !important;
    }
    .print-template table,
    .print-template tr {
      page-break-inside: avoid !important;
    }
    .print-template td,
    .print-template th {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
  }
`;

/** 销项发票打印模板：开票申请单 */
const InvoiceOutPrintTemplate = forwardRef<
  HTMLDivElement,
  InvoiceOutPrintTemplateProps
>(function InvoiceOutPrintTemplate({ invoice, contract }, ref) {
  const totalInvoiced = Number(contract?.total_invoiced ?? 0);
  const currentAmount = Number(invoice.inv_amt ?? 0);
  const hasTotalInvoiced =
    contract?.total_invoiced !== null &&
    contract?.total_invoiced !== undefined &&
    contract?.total_invoiced !== '';
  const previousInvoiced = hasTotalInvoiced
    ? totalInvoiced - currentAmount
    : null;

  return (
    <div className="print-template" ref={ref}>
      <div className="header">
        <h1>开票申请</h1>
      </div>
      <div className="header-info">
        <div>申请时间: {formatPrintDate(invoice.inv_date)}</div>
        <div>申请部门: 项目管理中心</div>
        <div>金额单位: 元</div>
      </div>
      <table>
        <colgroup>
          <col className="col-seq" />
          <col className="col-project" />
          <col className="col-contract-amount" />
          <col className="col-counterparty" />
          <col className="col-tax-rate" />
          <col className="col-previous-invoiced" />
          <col className="col-current-invoice" />
          <col className="col-remarks" />
        </colgroup>
        <thead>
          <tr>
            <th className="text-center">序号</th>
            <th className="text-center">项目名称</th>
            <th className="text-center cell-amount">合同总价</th>
            <th className="text-center">对方单位</th>
            <th className="text-center">税率</th>
            <th className="text-center cell-amount">前期已开票</th>
            <th className="text-center cell-amount">本次开票金额</th>
            <th className="text-center">备注</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="text-center">1</td>
            <td className="cell-text">
              {contract?.contract_name || invoice.main_contract_name || '-'}
            </td>
            <td className="text-right cell-amount">
              {formatAmount(contract?.contract_amt)}
            </td>
            <td className="cell-text">{invoice.buyer_name || '-'}</td>
            <td className="text-center">{formatTaxRate(invoice.tax_rate)}</td>
            <td className="text-right cell-amount">
              {previousInvoiced === null ? '-' : formatAmount(previousInvoiced)}
            </td>
            <td className="text-right cell-amount">
              {formatAmount(invoice.inv_amt)}
            </td>
            <td className="cell-remarks">{invoice.remarks ?? ''}</td>
          </tr>
        </tbody>
      </table>
      <div className="signature-section">
        <div className="signature-item">经办人：</div>
        <div className="signature-item">审核人：</div>
        <div className="signature-item">财务部：</div>
      </div>
    </div>
  );
});

/** 将指定模板节点放入隐藏 iframe 中打印，避免带出抽屉或页面其他内容 */
export function printInvoiceOutTemplate(
  node: HTMLDivElement | null,
  documentTitle: string,
) {
  if (!node) return;
  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);
  const doc = iframe.contentWindow?.document;
  if (!doc) {
    iframe.remove();
    return;
  }
  iframe.onload = () => {
    iframe.contentWindow?.focus();
    iframe.contentWindow?.print();
    setTimeout(() => iframe.remove(), 1000);
  };
  doc.open();
  doc.write(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${documentTitle}</title><style>${PRINT_STYLES}</style></head><body>${node.outerHTML}</body></html>`,
  );
  doc.close();
}

export default InvoiceOutPrintTemplate;
