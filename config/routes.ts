/**
 * @name umi 的路由配置
 * @description 只支持 path,component,routes,redirect,wrappers,name,icon 的配置
 * @param path  path 只支持两种占位符配置，第一种是动态参数 :id 的形式，第二种是 * 通配符，通配符只能出现路由字符串的最后。
 * @param component 配置 location 和 path 匹配后用于渲染的 React 组件路径。可以是绝对路径，也可以是相对路径，如果是相对路径，会从 src/pages 开始找起。
 * @param routes 配置子路由，通常在需要为多个路径增加 layout 组件时使用。
 * @param redirect 配置路由跳转
 * @param wrappers 配置路由组件的包装组件，通过包装组件可以为当前的路由组件组合进更多的功能。 比如，可以用于路由级别的权限校验
 * @param name 配置路由的标题（当前项目已移除国际化，直接填写中文）
 * @param icon 配置路由的图标，取值参考 https://ant.design/components/icon-cn， 注意去除风格后缀和大小写，如想要配置图标为 <StepBackwardOutlined /> 则取值应为 stepBackward 或 StepBackward，如想要配置图标为 <UserOutlined /> 则取值应为 user 或者 User
 * @param hideInMenu 不在侧边导航中显示
 * @doc https://umijs.org/docs/guides/routes
 */
export default [
  /**
   * 登录 / 注册相关页面（layout: false，不参与左侧导航）
   */
  {
    path: '/user',
    layout: false,
    routes: [
      {
        path: '/user/login',
        name: '登录',
        component: './user/login',
      },
      {
        path: '/user',
        redirect: '/user/login',
      },
      {
        name: '注册结果',
        icon: 'checkCircle',
        path: '/user/register-result',
        component: './user/register-result',
      },
      {
        name: '注册',
        icon: 'userAdd',
        path: '/user/register',
        component: './user/register',
      },
      {
        name: '404',
        component: './exception/404',
        path: '/user/*',
      },
    ],
  },

  /**
   * 业务功能模块（左侧导航，顺序即菜单顺序）
   * path / 页面目录 / 模块标识 / 数据表对应关系：
   * main    总包合同  main_contracts
   * sub     分包合同  sub_contracts
   * receive 收款管理  receipts
   * pay     付款管理  payments
   * in      进项发票  invoice_in
   * out     销项发票  invoice_out
   * bond    担保管理  bonds
   * company 单位管理  company
   * org     组织管理  orgs
   * user    用户管理  users / user_permissions（路由路径为 /users，避免与 /user/login 冲突）
   * system  系统管理  sys_settings
   * file    文件管理  files / file_modules / file_tags
   * log     日志设置  op_logs
   */
  {
    path: '/main',
    name: '总包合同',
    icon: 'fileText',
    component: './main',
  },
  {
    path: '/sub',
    name: '分包合同',
    icon: 'fileDone',
    component: './sub',
  },
  {
    path: '/receive',
    name: '收款管理',
    icon: 'moneyCollect',
    component: './receive',
  },
  {
    path: '/pay',
    name: '付款管理',
    icon: 'wallet',
    component: './pay',
  },
  {
    path: '/in',
    name: '进项发票',
    icon: 'import',
    component: './in',
  },
  {
    path: '/out',
    name: '销项发票',
    icon: 'export',
    component: './out',
  },
  {
    path: '/bond',
    name: '担保管理',
    icon: 'safetyCertificate',
    component: './bond',
  },
  {
    path: '/company',
    name: '单位管理',
    icon: 'bank',
    component: './company',
  },
  {
    path: '/org',
    name: '组织管理',
    icon: 'apartment',
    component: './org',
  },
  {
    path: '/users',
    name: '用户管理',
    icon: 'user',
    component: './users',
  },
  {
    path: '/system',
    name: '系统管理',
    icon: 'setting',
    component: './system',
  },
  {
    path: '/file',
    name: '文件管理',
    icon: 'folderOpen',
    component: './file',
  },
  {
    path: '/log',
    name: '日志设置',
    icon: 'fileSearch',
    component: './log',
  },

  /**
   * 以下为系统页面，不进左侧导航
   */
  {
    path: '/welcome',
    name: '欢迎',
    icon: 'home',
    component: './Welcome',
    hideInMenu: true,
  },
  {
    path: '/account',
    name: '个人页',
    icon: 'user',
    hideInMenu: true,
    routes: [
      {
        path: '/account',
        redirect: '/account/center',
      },
      {
        name: '个人中心',
        icon: 'user',
        path: '/account/center',
        component: './account/center',
      },
      {
        name: '个人设置',
        icon: 'setting',
        path: '/account/settings',
        component: './account/settings',
      },
    ],
  },
  {
    name: '异常页',
    icon: 'warning',
    path: '/exception',
    hideInMenu: true,
    routes: [
      {
        path: '/exception',
        redirect: '/exception/403',
      },
      {
        name: '403',
        icon: 'stop',
        path: '/exception/403',
        component: './exception/403',
      },
      {
        name: '404',
        icon: 'warning',
        path: '/exception/404',
        component: './exception/404',
      },
      {
        name: '500',
        icon: 'bug',
        path: '/exception/500',
        component: './exception/500',
      },
    ],
  },

  /**
   * 根路径重定向到第一个业务模块
   */
  {
    path: '/',
    layout: false,
    redirect: '/main',
  },
  {
    component: './exception/404',
    path: '/*',
  },
];
