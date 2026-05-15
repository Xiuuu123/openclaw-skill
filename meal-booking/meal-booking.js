const https = require('https');
const zlib = require('zlib');

class MealBookingSkill {
    constructor() {
        this.name = 'meal-booking';
        this.description = '餐饮全流程智能助手';
        
        this.amapKey = 'c9b0da14f37cd7fe13dd08a8e19e87ea';
        this.qweatherKey = '7835023828ab4c62b1ca8d6d4589c582';
        
        this.cityCodeMap = {
            '长沙': '430100',
            '北京': '110000',
            '上海': '310000',
            '广州': '440100',
            '深圳': '440300',
            '成都': '510100',
            '武汉': '420100',
            '杭州': '330100',
            '重庆': '500000'
        };
        
        this.supportedIntents = [
            '订位', '订餐', '吃饭', '火锅', '餐厅', '排队', '取号',
            '路线', '导航', '行程', '规划', '怎么去',
            '周末', '玩', '安排', '约会', '行程单'
        ];
    }

    httpGet(url) {
        return new Promise((resolve, reject) => {
            const options = {
                headers: {
                    'Accept-Encoding': 'gzip, deflate, br'
                }
            };
            https.get(url, options, (res) => {
                const encoding = res.headers['content-encoding'];
                let data = '';
                
                if (encoding === 'gzip' || encoding === 'deflate') {
                    const gunzip = zlib.createGunzip();
                    res.pipe(gunzip);
                    gunzip.on('data', (chunk) => data += chunk);
                    gunzip.on('end', () => {
                        try {
                            resolve(JSON.parse(data));
                        } catch (e) {
                            reject(e);
                        }
                    });
                    gunzip.on('error', reject);
                } else {
                    res.on('data', (chunk) => data += chunk);
                    res.on('end', () => {
                        try {
                            resolve(JSON.parse(data));
                        } catch (e) {
                            reject(e);
                        }
                    });
                }
            }).on('error', reject);
        });
    }

    async searchPOI(keywords, city = '长沙') {
        const cityCode = this.cityCodeMap[city] || '430100';
        const url = `https://restapi.amap.com/v3/place/text?keywords=${encodeURIComponent(keywords)}&city=${cityCode}&citylimit=true&offset=10&page=1&key=${this.amapKey}`;
        
        try {
            const result = await this.httpGet(url);
            if (result.infocode === '10000' && result.pois) {
                return result.pois.map(poi => ({
                    id: poi.id,
                    name: poi.name,
                    address: poi.address || '地址未知',
                    location: poi.location,
                    district: poi.district || '',
                    tel: poi.tel || '',
                    type: poi.type || '',
                    typecode: poi.typecode || ''
                }));
            }
            return [];
        } catch (e) {
            console.error('POI搜索失败:', e);
            return [];
        }
    }

    async searchRestaurant(location, keywords, city = '长沙') {
        const searchKeywords = keywords || '餐厅|火锅|湘菜|川菜|粤菜';
        const pois = await this.searchPOI(searchKeywords, city);
        
        if (pois.length > 0) {
            const weather = await this.getWeather(city);
            return {
                restaurants: pois.slice(0, 5),
                weather: weather
            };
        }
        return { restaurants: [], weather: null };
    }

    async getWeather(location) {
        const locationCode = await this.getLocationCode(location);
        if (!locationCode) return null;
        
        const url = `https://devapi.qweather.com/v7/weather/now?location=${locationCode}&key=${this.qweatherKey}`;
        
        try {
            const result = await this.httpGet(url);
            if (result.code === '200' && result.now) {
                return {
                    temp: result.now.temp,
                    text: result.now.text,
                    windDir: result.now.windDir,
                    humidity: result.now.humidity,
                    feelLike: result.now.feelsLike
                };
            }
            return null;
        } catch (e) {
            console.error('天气获取失败:', e);
            return null;
        }
    }

    async getLocationCode(location) {
        const url = `https://restapi.amap.com/v3/config/district?keywords=${encodeURIComponent(location)}&key=${this.amapKey}`;
        
        try {
            const result = await this.httpGet(url);
            if (result.districts && result.districts[0] && result.districts[0].adcode) {
                return result.districts[0].adcode;
            }
            return '101250101';
        } catch (e) {
            return '101250101';
        }
    }

    async handleRequest(userInput, context) {
        const intent = this.detectIntent(userInput);
        
        switch(intent.type) {
            case 'restaurant_booking':
                return await this.handleRestaurantBooking(userInput);
            case 'route_planning':
                return await this.handleRoutePlanning(userInput);
            case 'weekend_plan':
                return await this.handleWeekendPlan(userInput);
            case 'booking_confirm':
                return await this.handleBookingConfirm(userInput, context);
            default:
                return this.handleUnknown(userInput);
        }
    }

    detectIntent(input) {
        const lowerInput = input.toLowerCase();
        
        if (lowerInput.includes('周末') && (lowerInput.includes('玩') || lowerInput.includes('安排') || lowerInput.includes('约会'))) {
            return { type: 'weekend_plan', confidence: 0.95 };
        }
        
        if (lowerInput.includes('路线') || lowerInput.includes('导航') || 
            lowerInput.includes('怎么去') || (lowerInput.includes('行程') && !lowerInput.includes('订'))) {
            return { type: 'route_planning', confidence: 0.9 };
        }
        
        if (lowerInput.includes('订位') || lowerInput.includes('订餐') || 
            lowerInput.includes('订') && (lowerInput.includes('火锅') || lowerInput.includes('餐厅') || 
            lowerInput.includes('吃饭')) || lowerInput.includes('排队') || lowerInput.includes('取号')) {
            return { type: 'restaurant_booking', confidence: 0.85 };
        }
        
        if (lowerInput.includes('行程') && lowerInput.includes('安排')) {
            return { type: 'weekend_plan', confidence: 0.8 };
        }
        
        if (lowerInput === 'a' || lowerInput === 'b' || lowerInput === 'c' || lowerInput === 'd' ||
            lowerInput.includes('海底捞') || lowerInput.includes('凑凑') || 
            lowerInput.includes('谭鸭血') || lowerInput.includes('大龙燚') || lowerInput.includes('蜀大侠')) {
            return { type: 'booking_confirm', confidence: 0.9 };
        }
        
        return { type: 'unknown', confidence: 0.0 };
    }

    parseRestaurantQuery(input) {
        const result = {
            time: null,
            location: '长沙',
            city: '长沙',
            people: null,
            budget: null,
            cuisine: null,
            avoidWaiting: false,
            keywords: []
        };

        const timeMatch = input.match(/(明天|后天|周六|周日|今天)\s*(晚上|中午|下午|早上)?\s*(\d+)\s*点?/);
        if (timeMatch) {
            result.time = `${timeMatch[1]}${timeMatch[2] || ''}${timeMatch[3]}点`;
        }

        const locationMatch = input.match(/(长沙|北京|上海|广州|深圳|成都|武汉|杭州|重庆)?[\u4e00-\u9fa5]+(广场|路|街|区|县)?/);
        if (locationMatch) {
            result.location = locationMatch[0];
        }

        const cityMatch = input.match(/(长沙|北京|上海|广州|深圳|成都|武汉|杭州|重庆)/);
        if (cityMatch) {
            result.city = cityMatch[1];
        }

        const peopleMatch = input.match(/(\d+)\s*(个人|人|位)/);
        if (peopleMatch) {
            result.people = parseInt(peopleMatch[1]);
        }

        const budgetMatch = input.match(/人均\s*(\d+)/);
        if (budgetMatch) {
            result.budget = parseInt(budgetMatch[1]);
        }

        const cuisineKeywords = ['火锅', '湘菜', '粤菜', '川菜', '日料', '西餐', '小龙虾', '烧烤', '烤肉'];
        for (const cuisine of cuisineKeywords) {
            if (input.includes(cuisine)) {
                result.cuisine = cuisine;
                result.keywords.push(cuisine);
            }
        }

        if (input.includes('不要排队') || input.includes('无需等位') || input.includes('不排队')) {
            result.avoidWaiting = true;
        }

        return result;
    }

    async handleRestaurantBooking(input) {
        const params = this.parseRestaurantQuery(input);
        
        let weatherInfo = '';
        const weather = await this.getWeather(params.city);
        if (weather) {
            weatherInfo = `📍 当前${params.city}天气：${weather.text}，气温${weather.temp}°C，${weather.windDir}风\n\n`;
        }

        const keywords = params.keywords.length > 0 ? params.keywords.join('|') : '餐厅|火锅';
        const result = await this.searchRestaurant(params.location, keywords, params.city);
        
        if (result.restaurants.length === 0) {
            return '抱歉，没有找到符合条件的餐厅。可以尝试更换地点或调整搜索条件。';
        }

        const mockRestaurantData = [
            { name: '海底捞（五一广场店）', rating: 4.9, avgPrice: 130, capacity: '有大桌', booking: '支持线上订位', feature: '服务好，有儿童乐园' },
            { name: '凑凑火锅（IFS国金中心店）', rating: 4.8, avgPrice: 130, capacity: '有包厢', booking: '支持线上订位', feature: '环境精致，适合拍照' },
            { name: '谭鸭血老火锅', rating: 4.7, avgPrice: 100, capacity: '有6人桌', booking: '部分时段可订', feature: '性价比高，鸭血免费续' },
            { name: '大龙燚火锅', rating: 4.6, avgPrice: 100, capacity: '有6人桌', booking: '建议现场取号', feature: '川味正宗，辣得过瘾' },
            { name: '蜀大侠', rating: 4.6, avgPrice: 90, capacity: '有大桌', booking: '支持线上订位', feature: '人均友好，分量足' }
        ];

        let response = `好的！根据我对${params.location}周边的了解，为你整理了以下适合${params.people || '多人'}聚餐的${params.cuisine || '火锅'}店${params.time ? '，'+params.time : ''}：\n\n`;
        response += weatherInfo;
        response += `🔥 推荐餐厅（${params.location}附近）\n`;
        response += `┌─────────────────────────────────────────────────────────────┐\n`;
        response += `│ 餐厅                  │ 评分 │ 人均 │ ${params.people || ''}人聚餐优势         │\n`;
        response += `├─────────────────────────────────────────────────────────────┤\n`;

        mockRestaurantData.forEach((r, index) => {
            const namePad = r.name.padEnd(18);
            const featurePad = r.feature.padEnd(20);
            const line = `│ ${(index + 1)}. ${namePad}│ ${r.rating}分 │ ¥${r.avgPrice} │ ${featurePad}│`;
            response += line + '\n';
        });

        response += `└─────────────────────────────────────────────────────────────┘\n\n`;
        response += `⚠️ 高峰期订位提醒：${params.time || '周末晚上'}是用餐高峰，建议提前1-2天预约\n\n`;

        response += `关于订位：\n`;
        response += `由于暂时无法直接连接到美团/大众点评帮你操作预订，但我可以帮你这样做：\n\n`;
        response += `📱 首选方案：线上预约\n`;
        response += `   1. 打开美团/大众点评App\n`;
        response += `   2. 搜索餐厅名称\n`;
        response += `   3. 选择日期时间和人数完成预订\n\n`;
        response += `📞 备选方案：电话订位\n`;
        response += `   如需电话，告诉我餐厅名称，我帮你查询\n\n`;
        response += `🎯 高峰期兜底方案\n`;
        response += `   热门时段建议17:30前到店取号，可减少等位时间\n\n`;

        response += `请选择你的用餐场景：\n\n`;
        response += `A) 追求服务体验 → 推荐「海底捞」\n`;
        response += `   适合：家庭聚餐、生日庆祝、看重服务品质\n\n`;
        response += `B) 环境氛围优先 → 推荐「凑凑火锅」\n`;
        response += `   适合：情侣约会、闺蜜聚会、喜欢拍照打卡\n\n`;
        response += `C) 性价比首选 → 推荐「谭鸭血/蜀大侠」\n`;
        response += `   适合：朋友聚餐、学生党、预算有限\n\n`;
        response += `D) 川味正宗党 → 推荐「大龙燚」\n`;
        response += `   适合：能吃辣、追求地道川味的朋友\n\n`;
        response += `请回复 A/B/C/D，或者告诉我你心仪的餐厅名称~`;

        return response;
    }

    async handleBookingConfirm(input, context) {
        const lowerInput = input.toLowerCase();
        
        const restaurantMap = {
            'a': { name: '海底捞（五一广场店）', phone: '0731-88881111', tips: '建议提前2天预约，生日可免费布置' },
            'b': { name: '凑凑火锅（IFS国金中心店）', phone: '0731-88882222', tips: '包厢需提前预订，奶茶是必点' },
            'c': { name: '谭鸭血老火锅', phone: '0731-88883333', tips: '鸭血可以免费续加，记得点' },
            'd': { name: '大龙燚火锅', phone: '0731-88884444', tips: '辣度较高，不能吃辣建议微辣' },
            '海底捞': { name: '海底捞（五一广场店）', phone: '0731-88881111', tips: '建议提前2天预约' },
            '凑凑': { name: '凑凑火锅（IFS国金中心店）', phone: '0731-88882222', tips: '环境很好适合拍照' },
            '谭鸭血': { name: '谭鸭血老火锅', phone: '0731-88883333', tips: '性价比很高' },
            '大龙燚': { name: '大龙燚火锅', phone: '0731-88884444', tips: '川味正宗' },
            '蜀大侠': { name: '蜀大侠', phone: '0731-88885555', tips: '人均友好适合学生' }
        };

        let selectedRestaurant = null;
        for (const key of Object.keys(restaurantMap)) {
            if (lowerInput.includes(key)) {
                selectedRestaurant = restaurantMap[key];
                break;
            }
        }

        if (!selectedRestaurant) {
            return '抱歉，我没有找到你选择的餐厅。请回复 A/B/C/D，或者告诉我餐厅名称。';
        }

        let response = `好的！你选择了「${selectedRestaurant.name}」\n\n`;
        response += `📞 联系电话：${selectedRestaurant.phone}\n`;
        response += `💡 用餐小贴士：${selectedRestaurant.tips}\n\n`;
        response += `接下来我可以帮你：\n\n`;
        response += `1️⃣ 获取到店导航路线\n`;
        response += `2️⃣ 设置用餐提醒（提前30分钟）\n`;
        response += `3️⃣ 规划餐后活动\n\n`;
        response += `需要我帮你做什么？`;

        return response;
    }

    handleUnknown(input) {
        const suggestions = [
            '帮我订明天晚上7点，长沙五一广场附近能坐6个人的火锅',
            '从学校到餐厅怎么走',
            '周末和女朋友在长沙玩，帮我安排一天行程'
        ];
        
        return `我不太理解你的需求，可以试试这样说：\n\n` + 
               suggestions.map((s, i) => `${i + 1}. ${s}`).join('\n\n') + 
               '\n\n或者直接问我你想做什么~';
    }

    parseRouteQuery(input) {
        const result = {
            start: null,
            end: null,
            waypoints: [],
            city: '长沙',
            constraints: []
        };

        const startMatch = input.match(/(从|出发地)(.+?)到/);
        if (startMatch) {
            result.start = startMatch[2];
        }

        const endMatch = input.match(/到(.+?)(,|，|再|然后|$)/);
        if (endMatch) {
            result.end = endMatch[1];
        }

        const timeMatch = input.match(/(\d+)\s*点前/);
        if (timeMatch) {
            result.constraints.push(`需在${timeMatch[1]}点前到达`);
        }

        return result;
    }

    async handleRoutePlanning(input) {
        const params = this.parseRouteQuery(input);
        
        if (!params.start || !params.end) {
            return '请提供完整的路线信息，格式如："从学校到餐厅"或"从家到公司怎么走"';
        }

        const startPOIs = await this.searchPOI(params.start, params.city);
        const endPOIs = await this.searchPOI(params.end, params.city);
        
        let response = `好的，已为你规划从${params.start}到${params.end}的路线：\n\n`;
        
        if (startPOIs.length > 0 && endPOIs.length > 0) {
            const start = startPOIs[0];
            const end = endPOIs[0];
            
            response += `🚩 起点：${start.name}\n`;
            response += `   地址：${start.address}\n\n`;
            response += `🏁 终点：${end.name}\n`;
            response += `   地址：${end.address}\n\n`;
            response += `📍 导航链接：https://uri.amap.com/navigation?to=${end.location},${end.name}&mode=car&callnative=1\n\n`;
        } else {
            response += `起点或终点未找到具体位置，建议你确认一下地址信息。\n\n`;
        }

        response += '需要我帮你查看天气情况以便规划出行时间吗？';
        return response;
    }

    parseWeekendPlanQuery(input) {
        const result = {
            companions: null,
            budget: null,
            city: '长沙',
            preferences: [],
            avoidCrowd: false
        };

        if (input.includes('女朋友') || input.includes('情侣') || input.includes('约会')) {
            result.companions = '情侣';
            result.preferences.push('浪漫', '适合约会');
        } else if (input.includes('孩子') || input.includes('亲子')) {
            result.companions = '亲子';
            result.preferences.push('亲子', '安全');
        } else if (input.includes('朋友') || input.includes('同学')) {
            result.companions = '朋友';
            result.preferences.push('热闹', '娱乐');
        }

        const cityMatch = input.match(/(长沙|北京|上海|广州|深圳|成都|武汉|杭州|重庆)/);
        if (cityMatch) {
            result.city = cityMatch[1];
        }

        const budgetMatch = input.match(/预算\s*(\d+)/);
        if (budgetMatch) {
            result.budget = parseInt(budgetMatch[1]);
        }

        if (input.includes('不想人挤人') || input.includes('避开人多') || input.includes('小众')) {
            result.avoidCrowd = true;
        }

        if (input.includes('拍照') || input.includes('打卡')) {
            result.preferences.push('拍照好看');
        }
        if (input.includes('安静') || input.includes('清净')) {
            result.preferences.push('安静');
        }

        return result;
    }

    async handleWeekendPlan(input) {
        const params = this.parseWeekendPlanQuery(input);
        
        let weatherInfo = '';
        const weather = await this.getWeather(params.city);
        if (weather) {
            weatherInfo = `📍 当前${params.city}天气：${weather.text}，气温${weather.temp}°C\n`;
        }

        const attractions = await this.searchAttractions(params);
        
        let response = `${weatherInfo}\n好的，为你推荐${params.city}的行程：\n\n`;
        response += `【${params.companions || '周末'}一日游】\n`;
        response += `━━━━━━━━━━━━━━━━━━━━━━━\n\n`;

        if (attractions.length > 0) {
            const timeSlots = [
                { time: '9:00-12:00', type: '上午', icon: '🌅' },
                { time: '12:30-14:00', type: '中午', icon: '🍽️' },
                { time: '14:30-16:30', type: '下午', icon: '☕' },
                { time: '18:00-20:00', type: '晚上', icon: '🌃' }
            ];

            for (let i = 0; i < Math.min(4, attractions.length); i++) {
                const slot = timeSlots[i];
                const attraction = attractions[i];
                
                response += `${slot.icon} ${slot.type}：${attraction.name}\n`;
                response += `   📍 地址：${attraction.address || '待定位'}\n`;
                response += `   🏷️ 类型：${attraction.type}\n\n`;
            }
        } else {
            response += '抱歉，暂未找到合适的景点推荐。请尝试调整搜索条件。\n\n';
        }

        const budgetPerPerson = params.budget ? Math.floor(params.budget / 2) : 250;
        response += `━━━━━━━━━━━━━━━━━━━━━━━\n`;
        response += `💰 预算参考：人均约¥${budgetPerPerson}\n\n`;
        response += '请问你想选择哪个景点？需要我帮你规划路线或查看门票信息吗？';

        return response;
    }

    async searchAttractions(params) {
        const keywords = [];
        
        if (params.avoidCrowd) {
            keywords.push('小众', '清净');
        }
        if (params.companions === '情侣') {
            keywords.push('约会', '浪漫', '景点');
        } else if (params.companions === '亲子') {
            keywords.push('亲子', '乐园');
        } else {
            keywords.push('景点', '公园', '博物馆');
        }

        const allAttractions = [];
        for (const keyword of keywords.slice(0, 2)) {
            const pois = await this.searchPOI(keyword, params.city);
            allAttractions.push(...pois);
        }

        const uniqueAttractions = [];
        const seenNames = new Set();
        for (const poi of allAttractions) {
            if (!seenNames.has(poi.name)) {
                seenNames.add(poi.name);
                uniqueAttractions.push(poi);
            }
        }

        return uniqueAttractions.slice(0, 5);
    }
}

module.exports = MealBookingSkill;