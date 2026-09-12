/**
 * 种子脚本：为「2026年度零星工程施工车辆租赁」项目写入机械使用申请台账。
 *
 * 幂等：按 (项目, 申请项目, 计划使用时间, 车辆型号) 判重，重复执行不会产生重复数据。
 * 运行：npm run seed:machinery
 */
import 'reflect-metadata';
import AppDataSource from '../src/data-source';
import { Project, ProjectStatus } from '../src/domain/project.entity';
import { MachineryRequest } from '../src/domain/machinery-request.entity';

const PROJECT_NAME = '2026年度零星工程施工车辆租赁';

interface Row {
  itemName: string;
  plannedDate: string;
  plannedDuration: string;
  vehicleModel: string;
  vehicleType: string;
  purpose: string;
  hours: number;
  remark: string | null;
}

/**
 * 数据来自台账截图。
 * 注意：截图中部分单元格被列宽截断（标 ※ 的行），此处仅录入可见文本，可在后台页面补全。
 */
const ROWS: Row[] = [
  {
    itemName: '一期A配水池6号回流泵异响需吊装检查及一期A2C池72号搅拌器检查及更换',
    plannedDate: '2026-08-03',
    plannedDuration: '两天',
    vehicleModel: '25T吊机',
    vehicleType: '吊机',
    purpose: '一期A配水池6号内回流泵异常需吊装检查',
    hours: 4,
    remark: null,
  },
  {
    itemName: '一期厌氧池后端2-2搅拌机机械搅拌压罩，曝气充扬池石料回运',
    plannedDate: '2026-08-27',
    plannedDuration: '半天',
    vehicleModel: '25T吊机',
    vehicleType: '吊机',
    purpose: '一期厌氧池后端2-2搅拌机械卸压罩，需25T吊机',
    hours: 5,
    remark: null,
  },
  {
    itemName: '二期2号脱水机房补充链吊',
    plannedDate: '2026-08-05',
    plannedDuration: '一天',
    vehicleModel: '25T吊机',
    vehicleType: '吊机',
    purpose: '二期2号脱水机房补充链吊，需25T吊机',
    hours: 8,
    remark: null,
  },
  {
    itemName: '废旧仓库转运DN400不锈钢管至预制池处',
    plannedDate: '2026-07-31',
    plannedDuration: '半天',
    vehicleModel: '6.8米长货车', // ※ 截图截断
    vehicleType: '运输车辆',
    purpose: '废旧仓库转运DN400不锈钢管至预制池处',
    hours: 0.5,
    remark: null,
  },
  {
    itemName: '废旧仓库转运DN400不锈钢管至预制池处',
    plannedDate: '2026-07-31',
    plannedDuration: '半天',
    vehicleModel: '25T吊机',
    vehicleType: '吊机',
    purpose: '废旧仓库转运DN400不锈钢管至预制池处',
    hours: 4,
    remark: null,
  },
  {
    itemName: '市局处理1号碳源投加闸阀更换', // ※ 截图截断
    plannedDate: '2026-07-27',
    plannedDuration: '半天',
    vehicleModel: '50T吊机',
    vehicleType: '吊机',
    purpose: '市局处理1号碳源投加闸阀，需50T吊机',
    hours: 4,
    remark: null,
  },
  {
    itemName: '一期1号回流2池回流管灌漏挖掘',
    plannedDate: '2026-07-11',
    plannedDuration: '四天',
    vehicleModel: '60挖机',
    vehicleType: '挖机',
    purpose: '一期1号回流2池回流管灌漏挖掘',
    hours: 60,
    remark: null,
  },
  {
    itemName: '高位井回流1池阀板吊装',
    plannedDate: '2026-06-29',
    plannedDuration: '一天',
    vehicleModel: '100T吊机',
    vehicleType: '吊机',
    purpose: '高位井回流1池阀板吊装，需100T吊机',
    hours: 7,
    remark: null,
  },
  {
    itemName: '三期3号曝气池1号旁滤泵吊装',
    plannedDate: '2026-06-24',
    plannedDuration: '一天',
    vehicleModel: '25T吊机',
    vehicleType: '吊机',
    purpose: '三期3号曝气池1号旁滤泵吊装，需25T吊机',
    hours: 8,
    remark: null,
  },
];

async function main(): Promise<void> {
  const ds = AppDataSource;
  if (!ds.isInitialized) {
    await ds.initialize();
  }

  const projectsRepo = ds.getRepository(Project);
  const repo = ds.getRepository(MachineryRequest);

  // 1) 确保项目存在
  let project = await projectsRepo.findOne({ where: { name: PROJECT_NAME } });
  if (!project) {
    project = await projectsRepo.save(
      projectsRepo.create({
        name: PROJECT_NAME,
        description: '施工车辆/机械租赁，含吊机、挖机、运输车辆的使用申请台账',
        status: ProjectStatus.ONGOING,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
      }),
    );
    console.log(`已创建项目：${PROJECT_NAME} (id=${project.id})`);
  } else {
    console.log(`项目已存在：${PROJECT_NAME} (id=${project.id})`);
  }

  // 2) 写入申请台账（幂等）
  let inserted = 0;
  for (const row of ROWS) {
    const exists = await repo.findOne({
      where: {
        projectId: project.id,
        itemName: row.itemName,
        plannedDate: row.plannedDate,
        vehicleModel: row.vehicleModel,
      },
    });
    if (exists) continue;
    await repo.save(repo.create({ projectId: project.id, ...row }));
    inserted++;
  }
  console.log(`新增 ${inserted} 条机械使用申请，跳过已存在 ${ROWS.length - inserted} 条`);

  await ds.destroy();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
