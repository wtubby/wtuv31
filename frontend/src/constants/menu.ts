import {
  ApartmentOutlined,
  BankOutlined,
  ExportOutlined,
  FileDoneOutlined,
  FileSearchOutlined,
  FileTextOutlined,
  FolderOpenOutlined,
  ImportOutlined,
  MoneyCollectOutlined,
  SafetyCertificateOutlined,
  SettingOutlined,
  UserOutlined,
  WalletOutlined,
} from '@ant-design/icons';
import type { ComponentType, CSSProperties } from 'react';

export interface MenuConfigItem {
  path: string;
  label: string;
  moduleKey: string;
  icon: ComponentType<{ style?: CSSProperties }>;
}

/** 13 个业务菜单（顺序与旧路由表一致；URL 保持旧短路径） */
export const MENU_ITEMS: MenuConfigItem[] = [
  {
    path: '/main',
    label: '总包合同',
    moduleKey: 'main',
    icon: FileTextOutlined,
  },
  { path: '/sub', label: '分包合同', moduleKey: 'sub', icon: FileDoneOutlined },
  {
    path: '/receive',
    label: '收款管理',
    moduleKey: 'receive',
    icon: MoneyCollectOutlined,
  },
  { path: '/pay', label: '付款管理', moduleKey: 'pay', icon: WalletOutlined },
  { path: '/in', label: '进项发票', moduleKey: 'in', icon: ImportOutlined },
  { path: '/out', label: '销项发票', moduleKey: 'out', icon: ExportOutlined },
  {
    path: '/bond',
    label: '担保管理',
    moduleKey: 'bond',
    icon: SafetyCertificateOutlined,
  },
  {
    path: '/company',
    label: '单位管理',
    moduleKey: 'company',
    icon: BankOutlined,
  },
  {
    path: '/org',
    label: '组织管理',
    moduleKey: 'org',
    icon: ApartmentOutlined,
  },
  { path: '/users', label: '用户管理', moduleKey: 'user', icon: UserOutlined },
  {
    path: '/system',
    label: '系统管理',
    moduleKey: 'system',
    icon: SettingOutlined,
  },
  {
    path: '/file',
    label: '文件管理',
    moduleKey: 'file',
    icon: FolderOpenOutlined,
  },
  {
    path: '/log',
    label: '日志设置',
    moduleKey: 'log',
    icon: FileSearchOutlined,
  },
];
