from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from app.core.config import settings
from app.core.security import (
    hash_password,
    verify_password,
    hash_token,
    create_access_token,
    create_refresh_token,
)
from app.dependencies import get_db
from app.models.user import User
from app.models.token import RefreshToken
from app.models.restaurant import Restaurant
from app.models.verification import RestaurantVerification
from app.schemas.auth import (
    RegisterRequest,
    OwnerRegisterRequest,
    OwnerRegisterResponse,
    OwnerRestaurantSummary,
    VerificationSummary,
    UserResponse,
    LoginRequest,
    TokenResponse,
    RefreshTokenRequest,
    RevokeTokenRequest,
    MessageResponse,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

@router.post(
    "/register",
    response_model=TokenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a new user account"
)
async def register(
    data: RegisterRequest,
    db: AsyncSession = Depends(get_db)
):
    # Check if email is already registered
    existing_user_query = select(User).where(User.email == data.email.lower().strip())
    existing_user = (await db.execute(existing_user_query)).scalar_one_or_none()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists"
        )

    # Hash password with bcrypt
    hashed = hash_password(data.password)

    # Public registration strictly creates traveller accounts;
    # owner/admin roles require an authorized provisioning or approval workflow.
    new_user = User(
        email=data.email.lower().strip(),
        password_hash=hashed,
        name=data.name.strip(),
        phone=data.phone.strip() if data.phone else None,
        role="traveller",
        is_active=True,
    )
    db.add(new_user)
    await db.flush() # Populate new_user.id

    # Generate tokens
    access_token = create_access_token(subject=str(new_user.id), role=new_user.role)
    raw_refresh_token, token_hash, expires_at = create_refresh_token(user_id=str(new_user.id))

    # Store refresh token hash
    refresh_record = RefreshToken(
        user_id=new_user.id,
        token_hash=token_hash,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(refresh_record)
    await db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )

@router.post(
    "/register-owner",
    response_model=OwnerRegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a restaurant/cafe owner with KYC/FSSAI verification",
)
async def register_owner(
    data: OwnerRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    normalized_email = data.email.lower().strip()
    existing_user_query = select(User).where(User.email == normalized_email)
    existing_user = (await db.execute(existing_user_query)).scalar_one_or_none()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    hashed = hash_password(data.password)

    new_owner = User(
        email=normalized_email,
        password_hash=hashed,
        name=data.name.strip(),
        phone=data.phone.strip() if data.phone else None,
        role="owner",
        is_active=True,
    )
    db.add(new_owner)
    await db.flush()

    new_restaurant = Restaurant(
        owner_id=new_owner.id,
        name=data.restaurant_name.strip(),
        is_manual_entry=True,
        status="pending_verification",
        address=data.address.strip(),
        city=data.city.strip(),
        latitude=data.latitude,
        longitude=data.longitude,
        cuisine=data.cuisine.strip(),
        phone=data.phone.strip() if data.phone else None,
        contact_email=str(data.contact_email or normalized_email).lower().strip(),
    )
    db.add(new_restaurant)
    await db.flush()

    verification = RestaurantVerification(
        restaurant_id=new_restaurant.id,
        document_type=data.document_type,
        document_url=data.document_url.strip(),
        license_number=data.license_number.strip(),
        submitted_notes=data.submitted_notes.strip() if data.submitted_notes else None,
        status="pending",
    )
    db.add(verification)
    await db.flush()

    access_token = create_access_token(subject=str(new_owner.id), role=new_owner.role)
    raw_refresh_token, token_hash, expires_at = create_refresh_token(user_id=str(new_owner.id))

    refresh_record = RefreshToken(
        user_id=new_owner.id,
        token_hash=token_hash,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(refresh_record)
    await db.commit()

    return OwnerRegisterResponse(
        access_token=access_token,
        refresh_token=raw_refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserResponse.model_validate(new_owner),
        restaurant=OwnerRestaurantSummary.model_validate(new_restaurant),
        verification=VerificationSummary.model_validate(verification),
    )

@router.post(
    "/login",
    response_model=TokenResponse,
    summary="Authenticate user and issue tokens"
)
async def login(
    data: LoginRequest,
    db: AsyncSession = Depends(get_db)
):
    stmt = select(User).where(User.email == data.email.lower().strip())
    user = (await db.execute(stmt)).scalar_one_or_none()

    if not user or not verify_password(data.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is deactivated"
        )

    # Generate tokens
    access_token = create_access_token(subject=str(user.id), role=user.role)
    raw_refresh_token, token_hash, expires_at = create_refresh_token(user_id=str(user.id))

    # Store refresh token hash
    refresh_record = RefreshToken(
        user_id=user.id,
        token_hash=token_hash,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(refresh_record)
    await db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=raw_refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )

@router.post(
    "/register-owner",
    response_model=OwnerRegisterResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register a restaurant/cafe owner with KYC/FSSAI verification",
)
async def register_owner(
    data: OwnerRegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    normalized_email = data.email.lower().strip()
    existing_user_query = select(User).where(User.email == normalized_email)
    existing_user = (await db.execute(existing_user_query)).scalar_one_or_none()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email address already exists",
        )

    hashed = hash_password(data.password)

    new_owner = User(
        email=normalized_email,
        password_hash=hashed,
        name=data.name.strip(),
        phone=data.phone.strip() if data.phone else None,
        role="owner",
        is_active=True,
    )
    db.add(new_owner)
    await db.flush()

    new_restaurant = Restaurant(
        owner_id=new_owner.id,
        name=data.restaurant_name.strip(),
        is_manual_entry=True,
        status="pending_verification",
        address=data.address.strip(),
        city=data.city.strip(),
        latitude=data.latitude,
        longitude=data.longitude,
        cuisine=data.cuisine.strip(),
        phone=data.phone.strip() if data.phone else None,
        contact_email=str(data.contact_email or normalized_email).lower().strip(),
    )
    db.add(new_restaurant)
    await db.flush()

    verification = RestaurantVerification(
        restaurant_id=new_restaurant.id,
        document_type=data.document_type,
        document_url=data.document_url.strip(),
        license_number=data.license_number.strip(),
        submitted_notes=data.submitted_notes.strip() if data.submitted_notes else None,
        status="pending",
    )
    db.add(verification)
    await db.flush()

    access_token = create_access_token(subject=str(new_owner.id), role=new_owner.role)
    raw_refresh_token, token_hash, expires_at = create_refresh_token(user_id=str(new_owner.id))

    refresh_record = RefreshToken(
        user_id=new_owner.id,
        token_hash=token_hash,
        expires_at=expires_at,
        revoked=False,
    )
    db.add(refresh_record)
    await db.commit()

    return OwnerRegisterResponse(
        access_token=access_token,
        refresh_token=raw_refresh_token,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
        user=UserResponse.model_validate(new_owner),
        restaurant=OwnerRestaurantSummary.model_validate(new_restaurant),
        verification=VerificationSummary.model_validate(verification),
    )

@router.post(
    "/refresh",
    response_model=TokenResponse,
    summary="Rotate refresh token and issue new access token"
)
async def refresh_tokens(
    data: RefreshTokenRequest,
    db: AsyncSession = Depends(get_db)
):
    provided_hash = hash_token(data.refresh_token)

    stmt = select(RefreshToken).where(RefreshToken.token_hash == provided_hash)
    token_record = (await db.execute(stmt)).scalar_one_or_none()

    if not token_record or not token_record.is_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid, expired, or revoked refresh token",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # Invalidate the used refresh token (token rotation)
    token_record.revoked = True

    # Retrieve associated user
    user_stmt = select(User).where(User.id == token_record.user_id)
    user = (await db.execute(user_stmt)).scalar_one_or_none()
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Associated user is invalid or deactivated",
        )

    # Issue new access token and new rotated refresh token
    access_token = create_access_token(subject=str(user.id), role=user.role)
    new_raw_refresh, new_token_hash, new_expires_at = create_refresh_token(user_id=str(user.id))

    new_token_record = RefreshToken(
        user_id=user.id,
        token_hash=new_token_hash,
        expires_at=new_expires_at,
        revoked=False,
    )
    db.add(new_token_record)
    await db.commit()

    return TokenResponse(
        access_token=access_token,
        refresh_token=new_raw_refresh,
        token_type="bearer",
        expires_in=settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60,
    )

@router.post(
    "/revoke",
    response_model=MessageResponse,
    summary="Revoke a refresh token (Sign Out)"
)
async def revoke_token(
    data: RevokeTokenRequest,
    db: AsyncSession = Depends(get_db)
):
    provided_hash = hash_token(data.refresh_token)

    stmt = select(RefreshToken).where(RefreshToken.token_hash == provided_hash)
    token_record = (await db.execute(stmt)).scalar_one_or_none()

    if token_record and not token_record.revoked:
        token_record.revoked = True
        await db.commit()

    return MessageResponse(message="Token successfully revoked")
