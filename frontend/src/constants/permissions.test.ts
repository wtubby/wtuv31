import { describe, expect, it } from 'vitest';
import type { ModulePermission } from './permissions';
import { resolveModuleAccess, resolveModuleEdit } from './permissions';

const makePermissions = (
  entries: Partial<Record<string, boolean>>,
): ModulePermission[] =>
  Object.entries(entries).map(([moduleKey, allowed]) => ({
    moduleKey,
    canView: Boolean(allowed),
    canEdit: false,
  }));

describe('constants/permissions resolveModuleAccess', () => {
  it('未登录时不具备任何模块权限', () => {
    expect(resolveModuleAccess({ role: null, permissions: [] }, 'main')).toBe(
      false,
    );
  });

  it('管理员默认拥有全部模块权限（含仅管理员模块）', () => {
    expect(
      resolveModuleAccess({ role: 'admin', permissions: [] }, 'main'),
    ).toBe(true);
    expect(
      resolveModuleAccess({ role: 'admin', permissions: [] }, 'system'),
    ).toBe(true);
    expect(
      resolveModuleAccess({ role: 'admin', permissions: [] }, 'user'),
    ).toBe(true);
  });

  it('普通用户按 canView/canEdit 判断业务模块权限', () => {
    const permissions = makePermissions({ main: true, sub: false });
    expect(resolveModuleAccess({ role: 'finance', permissions }, 'main')).toBe(
      true,
    );
    expect(resolveModuleAccess({ role: 'finance', permissions }, 'sub')).toBe(
      false,
    );
    expect(
      resolveModuleAccess({ role: 'finance', permissions }, 'receive'),
    ).toBe(false);
  });

  it('仅查看或仅编辑均视为可访问', () => {
    const permissions: ModulePermission[] = [
      { moduleKey: 'main', canView: false, canEdit: true },
    ];
    expect(resolveModuleAccess({ role: 'user', permissions }, 'main')).toBe(
      true,
    );
  });

  it('非管理员即使配置了权限也不可访问管理员专属模块', () => {
    const permissions = makePermissions({
      user: true,
      system: true,
      log: true,
    });
    expect(resolveModuleAccess({ role: 'finance', permissions }, 'user')).toBe(
      false,
    );
    expect(
      resolveModuleAccess({ role: 'finance', permissions }, 'system'),
    ).toBe(false);
    expect(resolveModuleAccess({ role: 'finance', permissions }, 'log')).toBe(
      false,
    );
  });

  it('权限数组缺失时普通用户不可访问业务模块', () => {
    expect(
      resolveModuleAccess({ role: 'user', permissions: null }, 'main'),
    ).toBe(false);
  });
});

describe('constants/permissions resolveModuleEdit', () => {
  it('管理员默认可编辑所有模块', () => {
    expect(resolveModuleEdit({ role: 'admin', permissions: [] }, 'main')).toBe(
      true,
    );
    expect(
      resolveModuleEdit({ role: 'admin', permissions: [] }, 'system'),
    ).toBe(true);
  });

  it('普通用户仅 canEdit 为真时可编辑', () => {
    const permissions: ModulePermission[] = [
      { moduleKey: 'main', canView: true, canEdit: false },
      { moduleKey: 'sub', canView: true, canEdit: true },
    ];
    expect(resolveModuleEdit({ role: 'finance', permissions }, 'main')).toBe(
      false,
    );
    expect(resolveModuleEdit({ role: 'finance', permissions }, 'sub')).toBe(
      true,
    );
    expect(resolveModuleEdit({ role: 'finance', permissions }, 'bond')).toBe(
      false,
    );
  });

  it('仅管理员模块普通用户即使配置也不可编辑', () => {
    const permissions: ModulePermission[] = [
      { moduleKey: 'system', canView: true, canEdit: true },
    ];
    expect(resolveModuleEdit({ role: 'finance', permissions }, 'system')).toBe(
      false,
    );
  });

  it('未登录或权限缺失时不可编辑', () => {
    expect(resolveModuleEdit({ role: null, permissions: [] }, 'main')).toBe(
      false,
    );
    expect(resolveModuleEdit({ role: 'user', permissions: null }, 'main')).toBe(
      false,
    );
  });
});
