// MongoDB初始化脚本 - TradingAgents-CN
// 适配统一密码: docker123456

print('开始初始化TradingAgents数据库...');

db = db.getSiblingDB('admin');

try {
  db.createUser({
    user: 'tradingagents',
    pwd: 'docker123456',
    roles: [
      {
        role: 'readWrite',
        db: 'tradingagents'
      }
    ]
  });
  print('✓ 创建应用用户成功');
} catch (e) {
  print('⚠ 用户可能已存在: ' + e.message);
}

db = db.getSiblingDB('tradingagents');

print('\n创建集合...');

db.createCollection('users');
db.createCollection('user_sessions');
db.createCollection('user_activities');
db.createCollection('stock_basic_info');
db.createCollection('stock_financial_data');
db.createCollection('market_quotes');
db.createCollection('stock_news');
db.createCollection('analysis_tasks');
db.createCollection('analysis_reports');
db.createCollection('analysis_progress');
db.createCollection('screening_results');
db.createCollection('favorites');
db.createCollection('tags');
db.createCollection('system_config');
db.createCollection('model_config');
db.createCollection('sync_status');
db.createCollection('system_logs');
db.createCollection('token_usage');

print('✓ 集合创建完成');

print('\n创建索引...');

db.users.createIndex({ "username": 1 }, { unique: true });
db.users.createIndex({ "email": 1 }, { unique: true, sparse: true });
db.users.createIndex({ "created_at": 1 });

db.user_sessions.createIndex({ "session_id": 1 }, { unique: true });
db.user_sessions.createIndex({ "user_id": 1 });
db.user_sessions.createIndex({ "created_at": 1 }, { expireAfterSeconds: 86400 });

db.user_activities.createIndex({ "user_id": 1, "timestamp": -1 });
db.user_activities.createIndex({ "action_type": 1, "timestamp": -1 });

db.stock_basic_info.createIndex({ "code": 1, "source": 1 }, { unique: true });
db.stock_basic_info.createIndex({ "code": 1 });
db.stock_basic_info.createIndex({ "source": 1 });
db.stock_basic_info.createIndex({ "market": 1 });
db.stock_basic_info.createIndex({ "industry": 1 });
db.stock_basic_info.createIndex({ "updated_at": 1 });

db.stock_financial_data.createIndex({ "code": 1, "report_date": 1 });
db.stock_financial_data.createIndex({ "updated_at": 1 });

db.market_quotes.createIndex({ "code": 1 }, { unique: true });
db.market_quotes.createIndex({ "updated_at": 1 });

db.stock_news.createIndex({ "code": 1, "published_at": -1 });
db.stock_news.createIndex({ "title": "text", "content": "text" });
db.stock_news.createIndex({ "published_at": -1 });

db.analysis_tasks.createIndex({ "task_id": 1 }, { unique: true });
db.analysis_tasks.createIndex({ "user_id": 1, "created_at": -1 });
db.analysis_tasks.createIndex({ "status": 1, "created_at": -1 });
db.analysis_tasks.createIndex({ "symbol": 1, "created_at": -1 });

db.analysis_reports.createIndex({ "task_id": 1 });
db.analysis_reports.createIndex({ "symbol": 1, "created_at": -1 });
db.analysis_reports.createIndex({ "user_id": 1, "created_at": -1 });
db.analysis_reports.createIndex({ "market_type": 1, "created_at": -1 });
db.analysis_reports.createIndex({ "created_at": -1 });

db.analysis_progress.createIndex({ "task_id": 1 }, { unique: true });
db.analysis_progress.createIndex({ "updated_at": 1 }, { expireAfterSeconds: 3600 });

db.screening_results.createIndex({ "user_id": 1, "created_at": -1 });
db.screening_results.createIndex({ "created_at": -1 });

db.favorites.createIndex({ "user_id": 1, "symbol": 1 }, { unique: true });
db.favorites.createIndex({ "user_id": 1, "created_at": -1 });

db.tags.createIndex({ "user_id": 1, "name": 1 }, { unique: true });
db.tags.createIndex({ "user_id": 1 });

db.system_config.createIndex({ "key": 1 }, { unique: true });

db.model_config.createIndex({ "provider": 1, "model_name": 1 }, { unique: true });

db.sync_status.createIndex({ "data_type": 1 }, { unique: true });
db.sync_status.createIndex({ "last_sync_at": 1 });

db.system_logs.createIndex({ "level": 1, "timestamp": -1 });
db.system_logs.createIndex({ "timestamp": -1 }, { expireAfterSeconds: 604800 });

db.token_usage.createIndex({ "user_id": 1, "timestamp": -1 });
db.token_usage.createIndex({ "model": 1, "timestamp": -1 });
db.token_usage.createIndex({ "timestamp": -1 });

print('✓ 索引创建完成');

print('\n插入初始数据...');

db.system_config.insertMany([
  {
    key: 'system_version',
    value: 'v1.0.0-preview',
    description: '系统版本号',
    updated_at: new Date()
  },
  {
    key: 'max_concurrent_tasks',
    value: 3,
    description: '最大并发分析任务数',
    updated_at: new Date()
  },
  {
    key: 'default_research_depth',
    value: 2,
    description: '默认分析深度',
    updated_at: new Date()
  },
  {
    key: 'enable_realtime_pe_pb',
    value: true,
    description: '启用实时PE/PB计算',
    updated_at: new Date()
  }
]);

print('✓ 初始数据插入完成');

print('\n验证数据库初始化...');

var collections = db.getCollectionNames();
print('✓ 集合数量: ' + collections.length);

var indexes = 0;
collections.forEach(function(collName) {
  indexes += db.getCollection(collName).getIndexes().length;
});
print('✓ 索引数量: ' + indexes);

var configCount = db.system_config.count();
print('✓ 系统配置数量: ' + configCount);

print('\n========================================');
print('TradingAgents数据库初始化完成！');
print('========================================');
print('数据库: tradingagents');
print('root用户: admin');
print('root密码: docker123456');
print('应用用户: tradingagents');
print('应用密码: docker123456');
print('集合数: ' + collections.length);
print('索引数: ' + indexes);
print('========================================');
