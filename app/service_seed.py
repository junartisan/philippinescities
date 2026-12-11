from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import User
from app.service_models import LocationPSGC, ServiceCategory
from app.utils import slugify

ALL_MODES = ["WALK_IN", "HOME_SERVICE", "PICKUP_DELIVERY", "ONLINE_REMOTE"]
LOCAL_MODES = ["WALK_IN", "HOME_SERVICE", "PICKUP_DELIVERY"]
CARE_MODES = ["WALK_IN", "HOME_SERVICE", "ONLINE_REMOTE"]
REMOTE_MODES = ["ONLINE_REMOTE", "WALK_IN"]


def generic_schema(note_label: str = "What's included") -> dict:
    return {
        "type": "object",
        "properties": {
            "credentials": {
                "type": "array",
                "title": "Credentials & licenses",
                "items": {"type": "string"},
                "description": "e.g. TESDA NC II, PRC license, company certification",
            },
            "experience_years": {
                "type": "number",
                "title": "Years of experience",
                "minimum": 0,
            },
            "service_notes": {
                "type": "string",
                "title": note_label,
            },
        },
        "required": [],
    }


PICKLEBALL_SCHEMA = {
    "type": "object",
    "properties": {
        "certifications": {
            "type": "array",
            "title": "Certifications",
            "items": {
                "type": "string",
                "enum": [
                    "PPF Level 1",
                    "PPF Level 2",
                    "PhPA",
                    "PLCC",
                    "PPR",
                    "PCI",
                    "IPTPA",
                    "Unaccredited / Sparring Partner",
                ],
            },
            "uniqueItems": True,
        },
        "dupr_id": {"type": "string", "title": "DUPR ID"},
        "dupr_score": {
            "type": "number",
            "title": "DUPR score",
            "minimum": 2.0,
            "maximum": 8.0,
        },
        "dupr_verified": {"type": "boolean", "title": "DUPR verified"},
        "target_tiers": {
            "type": "array",
            "title": "Target player tiers",
            "items": {
                "type": "string",
                "enum": [
                    "Beginner / Under 3.0",
                    "Intermediate / 3.0-3.9",
                    "Competitive / 4.0+",
                    "Youth & Juniors",
                ],
            },
            "uniqueItems": True,
        },
        "pricing_matrix": {
            "type": "object",
            "title": "Session formats & pricing (PHP per hour)",
            "properties": {
                "one_on_one_private": {
                    "type": "number",
                    "title": "1-on-1 Private",
                    "minimum": 0,
                },
                "semi_private": {
                    "type": "number",
                    "title": "Semi-Private (2 players)",
                    "minimum": 0,
                },
                "small_group_clinic": {
                    "type": "number",
                    "title": "Small-Group Clinic (3-6 players)",
                    "minimum": 0,
                },
                "remote_video_analysis": {
                    "type": "number",
                    "title": "Remote Video Analysis",
                    "minimum": 0,
                },
            },
        },
        "court_fee_included": {"type": "boolean", "title": "Court fee included"},
        "provides_balls": {"type": "boolean", "title": "Provides balls"},
        "provides_ball_machine": {
            "type": "boolean",
            "title": "Provides ball machine",
        },
        "loaner_paddles_available": {
            "type": "boolean",
            "title": "Loaner paddles available",
        },
        "home_courts": {
            "type": "array",
            "title": "Home courts",
            "items": {"type": "string"},
        },
    },
    "required": ["target_tiers"],
}


PILLARS = [
    {
        "name": "Home Maintenance, Repair & Trades",
        "slug": "home-maintenance-repair-trades",
        "icon": "wrench",
        "description": "On-demand handyman, repair, and property upkeep services.",
        "modes": ALL_MODES,
        "children": [
            ("Cooling & Appliances", "cooling-appliances"),
            ("Utilities & Structure", "utilities-structure"),
            ("Property Upkeep", "property-upkeep"),
        ],
    },
    {
        "name": "Household Staff, Care & Errands",
        "slug": "household-staff-care-errands",
        "icon": "users",
        "description": "Household help, family care, pet care, and personal errands.",
        "modes": LOCAL_MODES,
        "children": [
            ("Domestic Manpower", "domestic-manpower"),
            ("Family & Elder Care", "family-elder-care"),
            ("Pet Care", "pet-care"),
            ("Personal Errands", "personal-errands"),
        ],
    },
    {
        "name": "Health, Beauty & Personal Wellness",
        "slug": "health-beauty-personal-wellness",
        "icon": "heart-pulse",
        "description": "Medical, therapy, beauty, and fitness services.",
        "modes": ALL_MODES,
        "children": [
            ("Medical & Dental", "medical-dental"),
            ("Therapy & Rehab", "therapy-rehab"),
            ("Beauty & Grooming", "beauty-grooming"),
            ("Body & Fitness", "body-fitness"),
        ],
    },
    {
        "name": "Personal Transport, Vehicle Care & Travel",
        "slug": "personal-transport-vehicle-care-travel",
        "icon": "car",
        "description": "Vehicle care, rentals, and personal travel services.",
        "modes": ALL_MODES,
        "children": [
            ("Vehicle Maintenance", "vehicle-maintenance"),
            ("Mobility & Rentals", "mobility-rentals"),
            ("Personal Travel", "personal-travel"),
        ],
    },
    {
        "name": "Personal Coaching, Tutoring & Skill Mastery",
        "slug": "personal-coaching-tutoring-skill-mastery",
        "icon": "graduation-cap",
        "description": "Academic tutors, coaches, and skill mentors.",
        "modes": ALL_MODES,
        "children": [
            ("Academic Support", "academic-support"),
            ("Languages & Arts", "languages-arts"),
            ("Life & Career Coaching", "life-career-coaching"),
            ("Sports & Athletic Coaching", "sports-athletic-coaching"),
        ],
    },
    {
        "name": "Tech, Gadgets & Personal Digital Help",
        "slug": "tech-gadgets-personal-digital-help",
        "icon": "laptop",
        "description": "Device repair, home tech setup, and digital support.",
        "modes": ALL_MODES,
        "children": [
            ("Device Repair", "device-repair"),
            ("Home Tech Setup", "home-tech-setup"),
            ("Personal Creative & Print", "personal-creative-print"),
        ],
    },
    {
        "name": "Personal Legal, Financial & Life Milestones",
        "slug": "personal-legal-financial-life-milestones",
        "icon": "scale",
        "description": "Legal, financial, and event services for life milestones.",
        "modes": ALL_MODES,
        "children": [
            ("Legal & Documentation", "legal-documentation"),
            ("Personal Finance & Protection", "personal-finance-protection"),
            ("Events & Celebrations", "events-celebrations"),
        ],
    },
    {
        "name": "Tailoring, Alterations & Specialty Repairs",
        "slug": "tailoring-alterations-specialty-repairs",
        "icon": "scissors",
        "description": "Tailoring, alteration, and specialty repair services.",
        "modes": LOCAL_MODES,
        "children": [
            ("Apparel & Footwear", "apparel-footwear"),
            ("Home & Gear", "home-gear"),
        ],
    },
]


PSGC_CITIES = [
    ("1374040000", "Quezon City", "Metro Manila", "National Capital Region", "HUC", 14.6760, 121.0437),
    ("1339000000", "Manila", "Metro Manila", "National Capital Region", "HUC", 14.5995, 120.9842),
    ("1376020000", "Makati", "Metro Manila", "National Capital Region", "HUC", 14.5547, 121.0244),
    ("1374030000", "Pasig", "Metro Manila", "National Capital Region", "HUC", 14.5764, 121.0851),
    ("1376070000", "Taguig", "Metro Manila", "National Capital Region", "HUC", 14.5176, 121.0509),
    ("1331000000", "Caloocan", "Metro Manila", "National Capital Region", "HUC", 14.6488, 120.9675),
    ("1375010000", "Valenzuela", "Metro Manila", "National Capital Region", "HUC", 14.7011, 120.9830),
    ("1374050000", "Parañaque", "Metro Manila", "National Capital Region", "HUC", 14.4793, 121.0198),
    ("1376040000", "Las Piñas", "Metro Manila", "National Capital Region", "HUC", 14.4506, 120.9830),
    ("1374010000", "Marikina", "Metro Manila", "National Capital Region", "HUC", 14.6507, 121.1029),
    ("1376030000", "Muntinlupa", "Metro Manila", "National Capital Region", "HUC", 14.4081, 121.0415),
    ("1374020000", "Mandaluyong", "Metro Manila", "National Capital Region", "HUC", 14.5794, 121.0359),
    ("1376050000", "Pasay", "Metro Manila", "National Capital Region", "HUC", 14.5378, 121.0014),
    ("1411020000", "Baguio", "Benguet", "Cordillera Administrative Region", "HUC", 16.4023, 120.5960),
    ("0155030000", "Dagupan", "Pangasinan", "Ilocos Region", "ICC", 16.0432, 120.3330),
    ("0128010000", "Laoag", "Ilocos Norte", "Ilocos Region", "HUC", 18.1978, 120.5936),
    ("0128280000", "Vigan", "Ilocos Sur", "Ilocos Region", "ICC", 17.5747, 120.3870),
    ("0155470000", "Urdaneta", "Pangasinan", "Ilocos Region", "ICC", 15.9761, 120.5711),
    ("0215290000", "Tuguegarao", "Cagayan", "Cagayan Valley", "HUC", 17.6132, 121.7270),
    ("0354010000", "Angeles", "Pampanga", "Central Luzon", "HUC", 15.1450, 120.5887),
    ("0354160000", "San Fernando", "Pampanga", "Central Luzon", "HUC", 15.0286, 120.6898),
    ("0372070000", "Olongapo", "Zambales", "Central Luzon", "HUC", 14.8292, 120.2828),
    ("0369160000", "Tarlac City", "Tarlac", "Central Luzon", "HUC", 15.4755, 120.5963),
    ("0314100000", "Malolos", "Bulacan", "Central Luzon", "HUC", 14.8443, 120.8115),
    ("0314250000", "San Jose del Monte", "Bulacan", "Central Luzon", "HUC", 14.8139, 121.0453),
    ("0458010000", "Antipolo", "Rizal", "Calabarzon", "HUC", 14.5878, 121.1760),
    ("0421030000", "Bacoor", "Cavite", "Calabarzon", "ICC", 14.4590, 120.9500),
    ("0421060000", "Dasmariñas", "Cavite", "Calabarzon", "ICC", 14.3294, 120.9367),
    ("0421140000", "Tagaytay", "Cavite", "Calabarzon", "ICC", 14.1153, 120.9621),
    ("0434050000", "Calamba", "Laguna", "Calabarzon", "ICC", 14.2117, 121.1653),
    ("0434280000", "Santa Rosa", "Laguna", "Calabarzon", "ICC", 14.3122, 121.1114),
    ("0456240000", "Lucena", "Quezon", "Calabarzon", "HUC", 13.9371, 121.6170),
    ("0410050000", "Batangas City", "Batangas", "Calabarzon", "HUC", 13.7565, 121.0583),
    ("0410090000", "Lipa", "Batangas", "Calabarzon", "ICC", 13.9411, 121.1638),
    ("0505060000", "Legazpi", "Albay", "Bicol Region", "HUC", 13.1391, 123.7438),
    ("0517240000", "Naga", "Camarines Sur", "Bicol Region", "HUC", 13.6218, 123.1948),
    ("0506240000", "Sorsogon City", "Sorsogon", "Bicol Region", "ICC", 12.9743, 124.0055),
    ("0630200000", "Iloilo City", "Iloilo", "Western Visayas", "HUC", 10.7202, 122.5621),
    ("0645010000", "Bacolod", "Negros Occidental", "Western Visayas", "HUC", 10.6765, 122.9509),
    ("0619080000", "Roxas City", "Capiz", "Western Visayas", "ICC", 11.5853, 122.7511),
    ("0746190000", "Dumaguete", "Negros Oriental", "Central Visayas", "ICC", 9.3068, 123.3054),
    ("0730600000", "Cebu City", "Cebu", "Central Visayas", "HUC", 10.3157, 123.8854),
    ("0730500000", "Mandaue", "Cebu", "Central Visayas", "HUC", 10.3237, 123.9229),
    ("0731100000", "Lapu-Lapu", "Cebu", "Central Visayas", "HUC", 10.3103, 123.9494),
    ("0722500000", "Talisay", "Cebu", "Central Visayas", "ICC", 10.2447, 123.8494),
    ("0712430000", "Tagbilaran", "Bohol", "Central Visayas", "ICC", 9.6500, 123.8500),
    ("0837470000", "Tacloban", "Leyte", "Eastern Visayas", "HUC", 11.2440, 125.0039),
    ("0837440000", "Ormoc", "Leyte", "Eastern Visayas", "HUC", 11.0064, 124.6075),
    ("0973320000", "Zamboanga City", "Zamboanga del Sur", "Zamboanga Peninsula", "HUC", 6.9214, 122.0790),
    ("0972050000", "Dipolog", "Zamboanga del Norte", "Zamboanga Peninsula", "ICC", 8.5883, 123.3406),
    ("0973050000", "Pagadian", "Zamboanga del Sur", "Zamboanga Peninsula", "ICC", 7.8257, 123.4370),
    ("1043050000", "Cagayan de Oro", "Misamis Oriental", "Northern Mindanao", "HUC", 8.4542, 124.6319),
    ("1035040000", "Iligan", "Lanao del Norte", "Northern Mindanao", "HUC", 8.2280, 124.2452),
    ("1043070000", "Gingoog", "Misamis Oriental", "Northern Mindanao", "ICC", 8.8278, 125.1000),
    ("1013120000", "Malaybalay", "Bukidnon", "Northern Mindanao", "ICC", 8.1575, 125.1279),
    ("1124020000", "Davao City", "Davao del Sur", "Davao Region", "HUC", 7.1907, 125.4553),
    ("1123230000", "Tagum", "Davao del Norte", "Davao Region", "ICC", 7.4478, 125.8078),
    ("1124030000", "Samal", "Davao del Norte", "Davao Region", "ICC", 7.0744, 125.7089),
    ("1263030000", "General Santos", "South Cotabato", "SOCCSKSARGEN", "HUC", 6.1164, 125.1716),
    ("1263060000", "Koronadal", "South Cotabato", "SOCCSKSARGEN", "ICC", 6.5031, 124.8469),
    ("1247040000", "Kidapawan", "Cotabato", "SOCCSKSARGEN", "ICC", 7.0083, 125.0894),
    ("1602020000", "Butuan", "Agusan del Norte", "Caraga", "HUC", 8.9475, 125.5406),
    ("1667240000", "Surigao City", "Surigao del Norte", "Caraga", "ICC", 9.7897, 125.4950),
    ("1298040000", "Cotabato City", "Maguindanao", "BARMM", "ICC", 7.2047, 124.2310),
    ("1536110000", "Marawi", "Lanao del Sur", "BARMM", "ICC", 8.0000, 124.2900),
]


def _upsert_location(db: Session, row: tuple) -> None:
    code, name, province, region, city_class, lat, lng = row
    location = db.get(LocationPSGC, code)
    if location is None:
        base_slug = slugify(name)
        slug = base_slug
        if db.scalar(select(LocationPSGC.psgc_code).where(LocationPSGC.slug == slug)):
            slug = f"{base_slug}-{slugify(province or 'philippines')}"
        location = LocationPSGC(
            psgc_code=code,
            name=name,
            province=province,
            region=region,
            city_class=city_class,
            slug=slug,
            lat=lat,
            lng=lng,
        )
        db.add(location)
    else:
        location.name = name
        location.province = province
        location.region = region
        location.city_class = city_class
        location.lat = lat
        location.lng = lng


def _upsert_category(
    db: Session,
    *,
    name: str,
    slug: str,
    parent_id: int | None,
    pillar_number: int,
    description: str,
    icon: str | None,
    modes: list[str],
    schema: dict,
) -> ServiceCategory:
    category = db.scalar(select(ServiceCategory).where(ServiceCategory.slug == slug))
    if category is None:
        category = ServiceCategory(
            name=name,
            slug=slug,
            parent_id=parent_id,
            pillar_number=pillar_number,
            description=description,
            icon=icon,
            allowed_fulfillment_modes=modes,
            attribute_schema=schema,
        )
        db.add(category)
        db.flush()
    else:
        category.name = name
        category.parent_id = parent_id
        category.pillar_number = pillar_number
        category.description = description
        category.icon = icon
        category.allowed_fulfillment_modes = modes
        category.attribute_schema = schema
    return category


def seed_services(db: Session) -> None:
    for row in PSGC_CITIES:
        _upsert_location(db, row)

    for pillar_number, pillar in enumerate(PILLARS, start=1):
        parent = _upsert_category(
            db,
            name=pillar["name"],
            slug=pillar["slug"],
            parent_id=None,
            pillar_number=pillar_number,
            description=pillar["description"],
            icon=pillar["icon"],
            modes=pillar["modes"],
            schema={"type": "object", "properties": {}, "required": []},
        )
        for child_name, child_slug in pillar["children"]:
            child = _upsert_category(
                db,
                name=child_name,
                slug=child_slug,
                parent_id=parent.id,
                pillar_number=pillar_number,
                description=f"{child_name} services under {pillar['name']}.",
                icon=pillar["icon"],
                modes=pillar["modes"],
                schema=generic_schema(),
            )
            if child_slug == "sports-athletic-coaching":
                _upsert_category(
                    db,
                    name="Pickleball Coaching",
                    slug="pickleball-coaching",
                    parent_id=child.id,
                    pillar_number=pillar_number,
                    description=(
                        "Certified pickleball coaching for beginners, intermediate, "
                        "competitive, and youth players."
                    ),
                    icon="trophy",
                    modes=["WALK_IN", "HOME_SERVICE", "ONLINE_REMOTE"],
                    schema=PICKLEBALL_SCHEMA,
                )

    db.commit()

