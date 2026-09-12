import { useMemo } from 'react';
import { Layout, Menu, Typography } from 'antd';
import {
  ApartmentOutlined,
  BankOutlined,
  BranchesOutlined,
  CommentOutlined,
  FileProtectOutlined,
  FileTextOutlined,
  ScheduleOutlined,
  SettingOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { setToken, getToken } from '../api/client';

const { Sider, Header, Content } = Layout;

const MENU_ITEMS = [
  { key: '/tasks', icon: <FileTextOutlined />, label: '工单台账' },
  { key: '/users', icon: <UserOutlined />, label: '用户管理' },
  { key: '/roles', icon: <TeamOutlined />, label: '角色管理' },
  { key: '/companies', icon: <BankOutlined />, label: '单位管理' },
  { key: '/contracts', icon: <FileProtectOutlined />, label: '合同管理' },
  { key: '/projects', icon: <ApartmentOutlined />, label: '项目管理' },
  { key: '/group-members', icon: <TeamOutlined />, label: '群成员管理' },
  { key: '/templates', icon: <ScheduleOutlined />, label: '定时工单模板' },
  { key: '/machinery-requests', icon: <FileTextOutlined />, label: '机械使用申请' },
  { key: '/chat-search', icon: <CommentOutlined />, label: '聊天记录检索' },
  { key: '/flow-definitions', icon: <BranchesOutlined />, label: '流程定义' },
  { key: '/configs', icon: <SettingOutlined />, label: '系统配置' },
];

export default function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();

  const selectedKey = useMemo(() => {
    // 详情页归到台账菜单。
    if (location.pathname.startsWith('/tasks')) return '/tasks';
    // 群聊页由项目管理进入，菜单仍高亮"项目管理"。
    if (location.pathname.startsWith('/groups')) return '/projects';
    const match = MENU_ITEMS.find((m) => location.pathname.startsWith(m.key));
    return match?.key ?? '/tasks';
  }, [location.pathname]);

  const handleLogout = () => {
    setToken(null);
    navigate('/login', { replace: true });
  };

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider theme="dark" width={220}>
        <div
          style={{
            height: 56,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#fff',
            fontSize: 16,
            fontWeight: 600,
          }}
        >
          轻联协作后台
        </div>
        <Menu
          theme="dark"
          mode="inline"
          selectedKeys={[selectedKey]}
          items={MENU_ITEMS}
          onClick={({ key }) => navigate(key)}
        />
      </Sider>
      <Layout>
        <Header
          style={{
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            borderBottom: '1px solid #f0f0f0',
          }}
        >
          <Typography.Text strong style={{ fontSize: 16 }}>
            管理后台
          </Typography.Text>
          <a onClick={handleLogout}>退出登录</a>
        </Header>
        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  );
}
